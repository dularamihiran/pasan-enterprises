const Machine = require('../models/Machine');
const Customer = require('../models/Customer');
const PastOrder = require('../models/PastOrder');
const SalesOrder = require('../models/SalesOrder');
const { findOrCreateCustomer, updateCustomerStats } = require('./customersController');
const { updateMachineStock } = require('./machinesController');
const { ConflictError } = require('../utils/errors');
const { round2, buildPayment } = require('../utils/payments');
const { getReservedByOthers, getFreeSerials, getSerialsError, releaseSerials } = require('../utils/serialReservations');

// Checks the serial numbers chosen for one sale item against the machine.
// Returns { serials } (normalized) or { error }.
// Rules:
//  - at most one serial per unit sold
//  - every serial must be in the machine's available serial numbers, and not
//    reserved by a sales order other than the one being converted
//  - units sold without a serial must come from stock that has no serial,
//    so the remaining stock never has fewer units than available serials
const resolveItemSerials = (machine, item, salesOrderId) => {
  const serials = Array.isArray(item.serialNumbers)
    ? item.serialNumbers.map(sn => String(sn).trim().toUpperCase()).filter(Boolean)
    : [];
  const available = machine.availableSerialNumbers || [];
  const quantity = Number(item.quantity);

  if (serials.length > quantity) {
    return { error: `${machine.name}: ${serials.length} serial numbers selected but only ${quantity} unit(s) are being sold` };
  }

  const duplicates = serials.filter((sn, i) => serials.indexOf(sn) !== i);
  if (duplicates.length > 0) {
    return { error: `${machine.name}: duplicate serial numbers ${[...new Set(duplicates)].join(', ')}` };
  }

  const serialsError = getSerialsError(machine, serials, salesOrderId);
  if (serialsError) {
    return { error: serialsError };
  }

  const unitsWithoutSerials = Math.max(machine.quantity - available.length, 0);
  if (quantity - serials.length > unitsWithoutSerials) {
    const minimum = quantity - unitsWithoutSerials;
    const freeCount = getFreeSerials(machine, salesOrderId).length;
    if (minimum > freeCount) {
      const orderNumbers = [...new Set(getReservedByOthers(machine, salesOrderId).map(r => r.salesOrderNumber))];
      return { error: `${machine.name}: only ${unitsWithoutSerials + freeCount} of ${machine.quantity} unit(s) in stock can be sold - the others are reserved for sales order ${orderNumbers.join(', ')}` };
    }
    return { error: `${machine.name}: select at least ${minimum} serial number(s) - only ${unitsWithoutSerials} unit(s) in stock have no serial number` };
  }

  return { serials };
};

// Loads the sales order that is being converted to an invoice, adds the payment
// received now (if any) and frees its reserved serial numbers for this sale.
// Saved together with the invoice at the end of the transaction.
const loadSalesOrderForSale = async ({ salesOrderId, salesOrderVersion, additionalPayment }, user, session) => {
  const salesOrder = await SalesOrder.findById(salesOrderId).session(session);
  if (!salesOrder) {
    throw new Error('Sales order not found');
  }
  if (salesOrder.invoiceId) {
    throw new Error(`Sales order ${salesOrder.salesOrderNumber} is already converted to invoice ${salesOrder.invoiceNumber}`);
  }
  if (salesOrderVersion !== salesOrder.__v) {
    throw new ConflictError(`Sales order ${salesOrder.salesOrderNumber} was changed after you opened it. Open it again from the Sales Orders page.`);
  }
  if (additionalPayment) {
    salesOrder.payments.push(buildPayment(additionalPayment, salesOrder.remainingAmount, user));
    await salesOrder.validate(); // updates paidAmount and remainingAmount
  }
  await releaseSerials(salesOrder._id, session);
  return salesOrder;
};

// The sale details of a sales order. Machines, quantities, prices, charges and
// payments are taken from the saved sales order, never from the request; only
// the customer details, serial numbers and delivery come from the Sell Item page.
const buildSaleFromSalesOrder = (salesOrder, body) => {
  const requestItems = Array.isArray(body.items) ? body.items : [];
  const lastPayment = salesOrder.payments[salesOrder.payments.length - 1];

  return {
    ...body,
    items: salesOrder.items.map((item) => ({
      machineId: item.machineId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      vatPercentage: item.vatPercentage,
      warrantyMonths: item.warrantyMonths,
      note: item.description,
      serialNumbers: requestItems.find((i) => String(i.machineId) === String(item.machineId))?.serialNumbers
    })),
    extras: salesOrder.extras,
    discountAmount: salesOrder.discountAmount,
    paymentType: salesOrder.remainingAmount > 0 ? 'partial' : 'full',
    paidAmount: salesOrder.paidAmount,
    paymentPeriodDays: 0, // the due date of the sales order is used instead
    paymentMethod: lastPayment?.method,
    chequeNumber: lastPayment?.chequeNumber
  };
};

// @desc    Process a sale. With salesOrderId, converts that sales order to an
//          invoice. It may be partly paid: the balance is then collected on the
//          invoice. additionalPayment is an optional payment received now:
//          { amount, paymentMethod, chequeNumber }
// @route   POST /api/sales
// @access  Private (requires logged-in user)
const processSale = async (req, res) => {
  const session = await require('mongoose').startSession();
  
  try {
    session.startTransaction();

    const salesOrder = req.body.salesOrderId
      ? await loadSalesOrderForSale(req.body, req.user, session)
      : null;
    
    const { 
      customerInfo, 
      items, 
      extras = [], 
      notes = '',
      vatRate = 15,
      discountAmount = 0,
      paymentType = 'full',
      paidAmount = 0,
      paymentPeriodDays = 60,
      paymentMethod = 'cash',
      chequeNumber = '',
      deliveryType = 'immediate',
      deliveryDate = null
    } = salesOrder ? buildSaleFromSalesOrder(salesOrder, req.body) : req.body;

    // Who made the sale: always the logged-in user (never trusted from the request body)
    const processedBy = req.user?.fullName || 'System';

    // Validate required fields
    if (!customerInfo || !customerInfo.name || !customerInfo.phone) {
      return res.status(400).json({
        success: false,
        message: 'Customer name and phone are required'
      });
    }

    // Delivery (warranty start) validation
    if (!['immediate', 'later'].includes(deliveryType)) {
      return res.status(400).json({
        success: false,
        message: "Delivery type must be 'immediate' or 'later'"
      });
    }
    let resolvedDeliveryDate;
    if (deliveryType === 'immediate') {
      resolvedDeliveryDate = new Date(); // warranty starts on the sale date
    } else if (deliveryDate) {
      resolvedDeliveryDate = new Date(deliveryDate);
      if (isNaN(resolvedDeliveryDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: 'Invalid delivery date'
        });
      }
    }

    if (!items || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one item is required'
      });
    }

    // Validate and process items
    const processedItems = [];
    // Serial numbers sold per machine; recorded in soldSerialNumbers once the
    // order ID is known
    const soldSerials = [];
    let subtotal = 0;

    console.log(`\n🛒 PROCESSING SALE WITH ${items.length} ITEMS:`);
      // Validate payment method and cheque number
      const validPaymentMethods = ['cash', 'bank transfer', 'cheque'];
      if (!validPaymentMethods.includes(paymentMethod)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid payment method. Must be one of: cash, bank transfer, cheque'
        });
      }

      if (paymentMethod === 'cheque' && !chequeNumber?.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Cheque number is required when payment method is cheque'
        });
      }

    items.forEach((item, index) => {
      console.log(`   Item ${index + 1}: machineId=${item.machineId}, quantity=${item.quantity}`);
    });

    for (const item of items) {
      if (!item.machineId || !item.quantity || item.quantity <= 0) {
        throw new Error('Invalid item data: machineId and quantity are required');
      }

      // Get machine details
      const machine = await Machine.findById(item.machineId).session(session);
      if (!machine) {
        throw new Error(`Machine not found: ${item.machineId}`);
      }

      // Check stock availability
      if (machine.quantity < item.quantity) {
        throw new Error(`Insufficient stock for ${machine.name}. Available: ${machine.quantity}, Requested: ${item.quantity}`);
      }

      // Validate selected serial numbers (optional)
      const { serials, error: serialError } = resolveItemSerials(machine, item, salesOrder?._id);
      if (serialError) {
        throw new Error(serialError);
      }

      // Converting a sales order: serial numbers must be given for every unit
      // that can have one
      if (salesOrder) {
        const requiredSerials = Math.min(item.quantity, getFreeSerials(machine, salesOrder._id).length);
        if (serials.length < requiredSerials) {
          throw new Error(`${machine.name}: select ${requiredSerials} serial number(s)`);
        }
      }

      // Direct sales use the inventory price; sales orders the agreed price
      const unitPrice = salesOrder ? item.unitPrice : machine.price;

      // Get per-item VAT percentage (default 18% if not provided)
      const itemVatPercentage = item.vatPercentage !== undefined ? item.vatPercentage : 18;
      
      // Get warranty months (default 12 if not provided)
      const warrantyMonths = item.warrantyMonths !== undefined ? item.warrantyMonths : 12;

      // The unit price already includes VAT
      // Calculate VAT amount: VAT = (VAT% / 100) × Total Price
      const vatAmountPerUnit = (itemVatPercentage / 100) * unitPrice;
      
      // Calculate base price: Base Price = Total Price - VAT Amount
      const basePricePerUnit = unitPrice - vatAmountPerUnit;
      
      // Calculate item subtotal (base price × quantity, without VAT)
      const itemSubtotal = basePricePerUnit * item.quantity;
      
      // Calculate total VAT for this item
      const itemVatAmount = vatAmountPerUnit * item.quantity;
      
      // Calculate total with VAT for this item
      const itemTotalWithVAT = unitPrice * item.quantity;
      
      subtotal += itemSubtotal;

      processedItems.push({
        machineId: machine._id,
        itemId: machine.itemId,
        name: machine.name,
        category: machine.category,
        quantity: item.quantity,
        unitPrice, // Store the full price (includes VAT)
        vatPercentage: itemVatPercentage,
        vatAmount: itemVatAmount,
        warrantyMonths: warrantyMonths,
        subtotal: itemSubtotal, // Base price * quantity (without VAT)
        totalWithVAT: itemTotalWithVAT,
        // Store per-unit values for accurate calculations after returns
        machine_price_per_unit: basePricePerUnit,
        vat_per_unit: vatAmountPerUnit,
        original_quantity: item.quantity,
        note: item.note || '', // Machine note/description
        serialNumbers: serials
      });

      // Update machine stock
      const oldQuantity = machine.quantity;
      machine.quantity -= item.quantity;
      const newQuantity = machine.quantity;

      if (serials.length > 0) {
        machine.availableSerialNumbers = machine.availableSerialNumbers.filter(sn => !serials.includes(sn));
        soldSerials.push({ machineId: machine._id, serials });
        console.log(`   Serial numbers sold: ${serials.join(', ')}`);
      }
      
      console.log(`📦 STOCK UPDATE: ${machine.name}`);
      console.log(`   Old Stock: ${oldQuantity}`);
      console.log(`   Sold Quantity: ${item.quantity}`);
      console.log(`   New Stock: ${newQuantity}`);
      console.log(`   Calculation: ${oldQuantity} - ${item.quantity} = ${newQuantity}`);
      
      await machine.save({ session });
    }

    // Process extras
    const processedExtras = extras.map(extra => {
      if (!extra.description || extra.amount === undefined || extra.amount < 0) {
        throw new Error('Extra charge must have description and valid amount');
      }
      return {
        description: extra.description.trim(),
        amount: parseFloat(extra.amount)
      };
    });

    const extrasTotal = processedExtras.reduce((sum, extra) => sum + extra.amount, 0);
    
    // Calculate total VAT from all items (already calculated per item)
    const totalVatAmount = processedItems.reduce((sum, item) => sum + item.vatAmount, 0);
    
    // Calculate total before discount (subtotal + VAT)
    const totalBeforeDiscount = subtotal + totalVatAmount;
    
    // Use discount amount directly, cap it to not exceed totalBeforeDiscount
    const finalDiscountAmount = Math.min(parseFloat(discountAmount) || 0, totalBeforeDiscount);
    
    // Calculate final total
    const finalTotal = totalBeforeDiscount - finalDiscountAmount + extrasTotal;
    
    const total = subtotal + extrasTotal; // Keep for backward compatibility

    // Find or create customer
    const customer = await findOrCreateCustomer(customerInfo);

    // Determine payment and order status
    // The balance of a sales order is kept to the cent, like its payments
    const balance = finalTotal - (paidAmount || 0);
    const remainingAmt = Math.max(0, salesOrder ? round2(balance) : Math.round(balance));
    const calcPaymentStatus = (remainingAmt === 0) ? 'full' : ((paidAmount && paidAmount > 0) ? 'partial' : 'pending');
    const calcOrderStatus = (remainingAmt === 0) ? 'Completed' : 'Processing';

    // Create order
    const order = new PastOrder({
      customerId: customer._id,
      customerInfo: {
        name: customerInfo.name,
        phone: customerInfo.phone,
        email: customerInfo.email || customer.email,
        nic: customerInfo.nic || customer.nic,
        address: customerInfo.address || customer.address
      },
      items: processedItems,
      extras: processedExtras,
      subtotal,
      vatRate: vatRate, // Keep for reference (not used in calculation anymore)
      vatAmount: totalVatAmount,
      totalBeforeDiscount,
      discountAmount: finalDiscountAmount,
      extrasTotal,
      total,
      finalTotal,
      // Payment fields
      paymentType,
      paidAmount,
      remainingAmount: remainingAmt,
      paymentPeriodDays,
      dueDate: salesOrder
        ? (remainingAmt > 0 ? salesOrder.dueDate : undefined)
        : (paymentType === 'partial' && paymentPeriodDays) ? new Date(Date.now() + paymentPeriodDays * 24 * 60 * 60 * 1000) : undefined,
      paymentStatus: calcPaymentStatus,
      orderStatus: calcOrderStatus, // Set based on payment status
      paymentMethod: paymentMethod,
      chequeNumber: paymentMethod === 'cheque' ? chequeNumber.trim() : undefined,
      // Record initial payment history if any amount paid at creation
      paymentHistory: salesOrder
        ? salesOrder.payments.map(({ amount, date, method, chequeNumber, recordedBy }) => ({
            amount, date, method, chequeNumber, updatedBy: recordedBy
          }))
        : (paidAmount && paidAmount > 0)
          ? [{
              amount: Math.round(paidAmount * 100) / 100,
              method: paymentMethod,
              chequeNumber: paymentMethod === 'cheque' ? chequeNumber.trim() : undefined,
              updatedBy: processedBy || 'System'
            }]
          : [],
      salesOrderId: salesOrder?._id,
      salesOrderNumber: salesOrder?.salesOrderNumber,
      proformaNumber: salesOrder?.proformaNumber,
      notes: notes.trim(),
      processedBy,
      // Delivery / warranty start
      deliveryType,
      deliveryDate: resolvedDeliveryDate,
      deliveryDateUpdatedBy: resolvedDeliveryDate ? processedBy : undefined
    });

    await order.save({ session });

    // Mark the sales order as invoiced, so it can't be converted twice, and
    // record the serial numbers that were actually sold
    if (salesOrder) {
      salesOrder.items.forEach((item, index) => {
        item.serialNumbers = processedItems[index].serialNumbers;
      });
      salesOrder.invoiceId = order._id;
      salesOrder.invoiceNumber = order.orderId;
      salesOrder.invoicedAt = new Date();
      await salesOrder.save({ session });
    }

    // Record sold serial numbers against the machines, with the order ID
    const soldAt = new Date();
    for (const { machineId, serials } of soldSerials) {
      await Machine.updateOne(
        { _id: machineId },
        {
          $push: {
            soldSerialNumbers: {
              $each: serials.map(serialNumber => ({ serialNumber, orderId: order.orderId, soldAt }))
            }
          }
        },
        { session }
      );
    }

    // Update customer statistics (use finalTotal for accurate stats)
    await updateCustomerStats(customer._id, finalTotal);

    // Commit transaction
    await session.commitTransaction();

    // Populate the order for response
    const populatedOrder = await PastOrder.findById(order._id)
      .populate('customerId', 'name phone email')
      .populate('items.machineId', 'itemId name category');

    res.status(201).json({
      success: true,
      message: 'Sale processed successfully',
      data: {
        order: populatedOrder,
        orderSummary: {
          orderId: order.orderId,
          itemCount: processedItems.reduce((sum, item) => sum + item.quantity, 0),
          subtotal,
          vatRate, // Keep for reference
          vatAmount: totalVatAmount,
          totalBeforeDiscount,
          discountAmount: finalDiscountAmount,
          extrasTotal,
          total,
          finalTotal,
          customer: {
            name: customer.name,
            phone: customer.phone
          }
        }
      }
    });

  } catch (error) {
    // Rollback transaction on error
    await session.abortTransaction();
    
    console.error('❌ Error processing sale:', error);
    
    if (error.name === 'ValidationError') {
      // Detailed validation error reporting
      const validationErrors = {};
      const errorMessages = [];
      
      Object.keys(error.errors).forEach(field => {
        const fieldError = error.errors[field];
        validationErrors[field] = {
          message: fieldError.message,
          value: fieldError.value,
          kind: fieldError.kind
        };
        errorMessages.push(`${field}: ${fieldError.message}`);
      });
      
      console.error('📋 Validation errors:', validationErrors);
      
      return res.status(400).json({
        success: false,
        message: 'Validation Error',
        details: `Field validation failed: ${errorMessages.join('; ')}`,
        errors: validationErrors,
        errorCount: errorMessages.length
      });
    }
    
    if (error.code === 11000) {
      // Handle duplicate key error (unique constraint)
      const field = Object.keys(error.keyPattern)[0];
      return res.status(400).json({
        success: false,
        message: `Duplicate ${field} error`,
        details: `A customer with this ${field} already exists`,
        field,
        value: error.keyValue[field]
      });
    }
    
    // Two people changed the same machine or sales order at the same moment
    const isConflict = error instanceof ConflictError || error.name === 'VersionError' ||
      error.errorLabels?.includes('TransientTransactionError') || error.hasErrorLabel?.('TransientTransactionError');

    res.status(isConflict ? 409 : 400).json({
      success: false,
      message: isConflict && !(error instanceof ConflictError)
        ? 'The stock or sales order was changed by someone else at the same time. Please try again.'
        : error.message || 'Error processing sale',
      details: 'Check server logs for more information'
    });
  } finally {
    session.endSession();
  }
};

// @desc    Validate sale data before processing
// @route   POST /api/sales/validate
// @access  Public
const validateSale = async (req, res) => {
  try {
    const { customerInfo, items, extras = [], salesOrderId } = req.body;

    // Validation results
    const validation = {
      isValid: true,
      errors: [],
      warnings: [],
      summary: {}
    };

    // Validate customer info
    if (!customerInfo || !customerInfo.name || !customerInfo.phone) {
      validation.isValid = false;
      validation.errors.push('Customer name and phone are required');
    }

    // Validate items
    if (!items || items.length === 0) {
      validation.isValid = false;
      validation.errors.push('At least one item is required');
      return res.json({ success: true, data: validation });
    }

    let subtotal = 0;
    const itemValidation = [];

    for (const item of items) {
      const itemCheck = {
        machineId: item.machineId,
        isValid: true,
        errors: [],
        warnings: []
      };

      if (!item.machineId || !item.quantity || item.quantity <= 0) {
        itemCheck.isValid = false;
        itemCheck.errors.push('Machine ID and valid quantity are required');
        validation.isValid = false;
      } else {
        // Check machine availability
        const machine = await Machine.findById(item.machineId);
        if (!machine) {
          itemCheck.isValid = false;
          itemCheck.errors.push('Machine not found');
          validation.isValid = false;
        } else {
          itemCheck.machineName = machine.name;
          itemCheck.unitPrice = machine.price;
          itemCheck.availableStock = machine.quantity;
          const serialError = resolveItemSerials(machine, item, salesOrderId).error;

          if (machine.quantity < item.quantity) {
            itemCheck.isValid = false;
            itemCheck.errors.push(`Insufficient stock. Available: ${machine.quantity}, Requested: ${item.quantity}`);
            validation.errors.push(`Insufficient stock for ${machine.name}. Available: ${machine.quantity}, Requested: ${item.quantity}`);
            validation.isValid = false;
          } else if (serialError) {
            itemCheck.isValid = false;
            itemCheck.errors.push(serialError);
            validation.errors.push(serialError);
            validation.isValid = false;
          } else {
            const itemSubtotal = machine.price * item.quantity;
            subtotal += itemSubtotal;
            itemCheck.subtotal = itemSubtotal;

            // Low stock warning
            if (machine.quantity - item.quantity <= 5) {
              itemCheck.warnings.push(`Stock will be low after sale: ${machine.quantity - item.quantity} remaining`);
              validation.warnings.push(`${machine.name} will have low stock after this sale`);
            }
          }
        }
      }

      itemValidation.push(itemCheck);
    }

    // Validate extras
    const extrasTotal = extras.reduce((sum, extra) => {
      if (extra.description && extra.amount >= 0) {
        return sum + parseFloat(extra.amount);
      }
      return sum;
    }, 0);

    // Summary
    validation.summary = {
      itemCount: items.reduce((sum, item) => sum + (item.quantity || 0), 0),
      uniqueItems: items.length,
      subtotal,
      extrasTotal,
      total: subtotal + extrasTotal
    };

    validation.itemValidation = itemValidation;

    res.json({
      success: true,
      data: validation
    });

  } catch (error) {
    console.error('Error validating sale:', error);
    res.status(500).json({
      success: false,
      message: 'Error validating sale data',
      error: error.message
    });
  }
};

// @desc    Get sales statistics
// @route   GET /api/sales/stats
// @access  Public
const getSalesStats = async (req, res) => {
  try {
    const today = new Date();
    const startOfDay = new Date(today.setHours(0, 0, 0, 0));
    const startOfWeek = new Date(today.setDate(today.getDate() - today.getDay()));
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    // Daily stats
    const dailyStats = await PastOrder.aggregate([
      { $match: { createdAt: { $gte: startOfDay } } },
      {
        $group: {
          _id: null,
          totalSales: { $sum: 1 },
          totalRevenue: { $sum: "$total" },
          averageOrderValue: { $avg: "$total" }
        }
      }
    ]);

    // Weekly stats
    const weeklyStats = await PastOrder.aggregate([
      { $match: { createdAt: { $gte: startOfWeek } } },
      {
        $group: {
          _id: null,
          totalSales: { $sum: 1 },
          totalRevenue: { $sum: "$total" }
        }
      }
    ]);

    // Monthly stats
    const monthlyStats = await PastOrder.aggregate([
      { $match: { createdAt: { $gte: startOfMonth } } },
      {
        $group: {
          _id: null,
          totalSales: { $sum: 1 },
          totalRevenue: { $sum: "$total" }
        }
      }
    ]);

    // Top selling items this month
    const topItems = await PastOrder.aggregate([
      { $match: { createdAt: { $gte: startOfMonth } } },
      { $unwind: "$items" },
      {
        $group: {
          _id: {
            machineId: "$items.machineId",
            name: "$items.name"
          },
          totalQuantity: { $sum: "$items.quantity" },
          totalRevenue: { $sum: "$items.subtotal" }
        }
      },
      { $sort: { totalQuantity: -1 } },
      { $limit: 10 }
    ]);

    res.json({
      success: true,
      data: {
        daily: dailyStats[0] || { totalSales: 0, totalRevenue: 0, averageOrderValue: 0 },
        weekly: weeklyStats[0] || { totalSales: 0, totalRevenue: 0 },
        monthly: monthlyStats[0] || { totalSales: 0, totalRevenue: 0 },
        topItems
      }
    });

  } catch (error) {
    console.error('Error fetching sales stats:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching sales statistics',
      error: error.message
    });
  }
};

module.exports = {
  processSale,
  validateSale,
  getSalesStats
};