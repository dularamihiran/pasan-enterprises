const mongoose = require('mongoose');
const SalesOrder = require('../models/SalesOrder');
const ProformaInvoice = require('../models/ProformaInvoice');
const { findOrCreateCustomer } = require('./customersController');
const { BadRequestError, ConflictError } = require('../utils/errors');
const { round2, parseAmount, parsePaymentMethod, buildPayment } = require('../utils/payments');
const { releaseSerials, reserveSerials } = require('../utils/serialReservations');
const {
  generateDocumentNumber,
  buildSalesDocument,
  toUserRef,
  listSalesDocuments,
  sendError
} = require('../utils/salesDocuments');

const DAY_MS = 24 * 60 * 60 * 1000;

// Loads a sales order that can still be changed
const findOpenSalesOrder = async (id) => {
  const salesOrder = mongoose.Types.ObjectId.isValid(id) ? await SalesOrder.findById(id) : null;
  if (!salesOrder) throw new BadRequestError('Sales order not found');
  if (salesOrder.invoiceId) {
    throw new BadRequestError(`Sales order ${salesOrder.salesOrderNumber} is already converted to invoice ${salesOrder.invoiceNumber}`);
  }
  return salesOrder;
};

// Applies corrections to the recorded payments. `edited` lists the payments to
// keep, each with its index in salesOrder.payments; the others are removed.
const correctPayments = (payments, edited) => {
  const indexes = edited.map((payment) => payment.index);
  if (new Set(indexes).size !== indexes.length || indexes.some((index) => !payments[index])) {
    throw new BadRequestError('Invalid payment');
  }
  return edited.map(({ index, ...changes }) => {
    const amount = parseAmount(changes.amount);
    if (amount === 0) throw new BadRequestError('Payment amounts must be greater than 0. Remove the payment instead.');
    const { date, recordedBy } = payments[index];
    return { amount, ...parsePaymentMethod(changes), date, recordedBy };
  });
};

// @desc    Create a sales order, directly or from a proforma invoice.
//          Reserves the selected serial numbers; does not affect stock.
// @route   POST /api/sales-orders
// @body    { customerInfo, items, extras, discountAmount, proformaInvoiceId?,
//            paymentType: 'full'|'partial', paidAmount, paymentMethod,
//            chequeNumber, paymentPeriodDays, expectedDeliveryDate? }
// @access  Private (requires logged-in user)
const createSalesOrder = async (req, res) => {
  try {
    const body = req.body || {};

    let proforma = null;
    if (body.proformaInvoiceId) {
      proforma = mongoose.Types.ObjectId.isValid(body.proformaInvoiceId)
        ? await ProformaInvoice.findById(body.proformaInvoiceId)
        : null;
      if (!proforma) throw new BadRequestError('The proforma invoice was not found');
      if (proforma.salesOrderId) {
        throw new BadRequestError(`Proforma invoice ${proforma.proformaNumber} is already converted to sales order ${proforma.salesOrderNumber}`);
      }
    }

    const salesOrder = new SalesOrder({
      salesOrderNumber: 'PENDING', // replaced below, once everything else is valid
      ...(await buildSalesDocument(body)),
      createdBy: toUserRef(req.user),
      proformaInvoiceId: proforma?._id,
      proformaNumber: proforma?.proformaNumber
    });

    // First payment (the advance). A partial payment may be 0: nothing paid yet
    const isPartial = body.paymentType === 'partial';
    const amount = isPartial ? parseAmount(body.paidAmount || 0) : salesOrder.finalTotal;
    if (isPartial && amount >= salesOrder.finalTotal) {
      throw new BadRequestError('For partial payments the paid amount must be less than the final total. Use Full Payment instead.');
    }
    if (amount > 0) {
      salesOrder.payments.push(buildPayment({ ...body, amount }, salesOrder.finalTotal, req.user));
    }

    const periodDays = parseInt(body.paymentPeriodDays, 10);
    if (isPartial && periodDays > 0) {
      salesOrder.dueDate = new Date(Date.now() + periodDays * DAY_MS);
    }
    if (body.expectedDeliveryDate) {
      salesOrder.expectedDeliveryDate = body.expectedDeliveryDate;
    }

    // Validate first so that rejected requests don't use up a number
    await salesOrder.validate();

    const customer = await findOrCreateCustomer(salesOrder.customerInfo);
    salesOrder.customerId = customer._id;
    salesOrder.salesOrderNumber = await generateDocumentNumber('salesOrder', 'SO');

    // Save the order, reserve its serial numbers and mark the proforma invoice
    // as converted together, so that a serial number is never promised twice and
    // one proforma invoice can never end up with two sales orders
    await mongoose.connection.transaction(async (session) => {
      await salesOrder.save({ session });
      await reserveSerials(salesOrder, session);
      if (proforma) {
        const { modifiedCount } = await ProformaInvoice.updateOne(
          { _id: proforma._id, salesOrderId: { $exists: false } },
          { salesOrderId: salesOrder._id, salesOrderNumber: salesOrder.salesOrderNumber },
          { session }
        );
        if (modifiedCount !== 1) {
          throw new BadRequestError(`Proforma invoice ${proforma.proformaNumber} is already converted to a sales order`);
        }
      }
    });

    res.status(201).json({
      success: true,
      message: 'Sales order saved successfully',
      data: salesOrder
    });
  } catch (error) {
    sendError(res, error, 'Failed to save sales order');
  }
};

// @desc    Get sales orders (newest first) with pagination and search
// @route   GET /api/sales-orders?page=1&limit=10&search=
// @access  Private (requires logged-in user)
const getAllSalesOrders = async (req, res) => {
  try {
    res.json(await listSalesDocuments(SalesOrder, ['salesOrderNumber', 'proformaNumber', 'invoiceNumber'], req.query));
  } catch (error) {
    sendError(res, error, 'Failed to fetch sales orders');
  }
};

// @desc    Get the summary numbers shown above the sales orders list. Only counts
//          orders that are not invoiced yet: after that, payments are on the invoice.
// @route   GET /api/sales-orders/stats
// @access  Private (requires logged-in user)
const getSalesOrderStats = async (req, res) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const open = { invoiceId: { $exists: false } };
    const [[totals], overdueCount] = await Promise.all([
      SalesOrder.aggregate([
        { $match: open },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            paid: { $sum: '$paidAmount' },
            balance: { $sum: '$remainingAmount' }
          }
        }
      ]),
      SalesOrder.countDocuments({ ...open, remainingAmount: { $gt: 0 }, dueDate: { $lt: startOfToday } })
    ]);

    res.json({
      success: true,
      data: {
        openCount: totals?.count || 0,
        paidAmount: totals?.paid || 0,
        balanceAmount: totals?.balance || 0,
        overdueCount
      }
    });
  } catch (error) {
    sendError(res, error, 'Failed to fetch sales order stats');
  }
};

// @desc    Edit a sales order that is not invoiced yet. The number, proforma
//          invoice and creator stay the same.
// @route   PUT /api/sales-orders/:id
// @body    { version, customerInfo, items, extras, discountAmount,
//            payments: [{ index, amount, paymentMethod, chequeNumber }],
//            dueDate?, expectedDeliveryDate? }
//          version: __v of the sales order the edit was based on
// @access  Private (requires logged-in user)
const updateSalesOrder = async (req, res) => {
  try {
    const body = req.body || {};
    const salesOrder = await findOpenSalesOrder(req.params.id);
    if (salesOrder.__v !== body.version) {
      throw new ConflictError('This sales order was changed by someone else after you opened it. Go back and open it again.');
    }

    salesOrder.set(await buildSalesDocument(body, salesOrder._id));
    if (!Array.isArray(body.payments)) throw new BadRequestError('The payments are missing');
    salesOrder.payments = correctPayments(salesOrder.payments, body.payments);
    salesOrder.dueDate = body.dueDate || undefined;
    salesOrder.expectedDeliveryDate = body.expectedDeliveryDate || undefined;
    salesOrder.lastEditedBy = req.user.fullName;
    salesOrder.lastEditedAt = new Date();

    await salesOrder.validate();
    if (salesOrder.paidAmount > round2(salesOrder.finalTotal)) {
      throw new BadRequestError(
        `The recorded payments (Rs. ${salesOrder.paidAmount.toFixed(2)}) are more than the new total (Rs. ${salesOrder.finalTotal.toFixed(2)})`
      );
    }

    const customer = await findOrCreateCustomer(salesOrder.customerInfo);
    salesOrder.customerId = customer._id;

    await mongoose.connection.transaction(async (session) => {
      await salesOrder.save({ session });
      await releaseSerials(salesOrder._id, session);
      await reserveSerials(salesOrder, session);
    });

    res.json({
      success: true,
      message: 'Sales order updated successfully',
      data: salesOrder
    });
  } catch (error) {
    sendError(res, error, 'Failed to update sales order');
  }
};

// @desc    Record a payment towards a sales order. Once it is invoiced,
//          payments are recorded on the invoice (see ordersController).
// @route   POST /api/sales-orders/:id/payments
// @body    { amount, paymentMethod, chequeNumber? }
// @access  Private (requires logged-in user)
const addPayment = async (req, res) => {
  try {
    const salesOrder = await findOpenSalesOrder(req.params.id);
    salesOrder.payments.push(buildPayment(req.body || {}, salesOrder.remainingAmount, req.user));
    await salesOrder.save();

    res.json({
      success: true,
      message: 'Payment recorded successfully',
      data: salesOrder
    });
  } catch (error) {
    sendError(res, error, 'Failed to record payment');
  }
};

module.exports = {
  createSalesOrder,
  getAllSalesOrders,
  getSalesOrderStats,
  updateSalesOrder,
  addPayment
};
