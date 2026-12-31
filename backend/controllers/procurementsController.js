const mongoose = require('mongoose');
const Procurement = require('../models/Procurement');
const SalesOrder = require('../models/SalesOrder');
const { BadRequestError, ConflictError } = require('../utils/errors');
const { generateDocumentNumber, toUserRef, listDocuments, sendError } = require('../utils/salesDocuments');

const { PROCUREMENT_STATUSES, NOT_RECEIVED_STATUSES } = Procurement;

const SEARCH_FIELDS = [
  'procurementNumber',
  'supplierReference',
  'supplier.name',
  'supplier.contactPerson',
  'salesOrderNumber',
  'customerName',
  'items.name',
  'shipping.trackingNumber',
  'createdBy.fullName'
];

// Fields left empty in a form are sent as '' or null: store them as not set
const orUndefined = (value) => (value === '' || value === null ? undefined : value);

const pick = (source, fields) =>
  Object.fromEntries(fields.map((field) => [field, orUndefined(source?.[field])]));

const SHIPPING_FIELDS = ['method', 'company', 'trackingNumber', 'dispatchDate', 'expectedArrivalDate', 'arrivalDate'];
const RECEIVED_FIELDS = ['receivedQuantity', 'condition', 'conditionNotes'];

// The sales order fields to save. A new link must be to a sales order that is not
// invoiced yet; an existing link is kept after its sales order is invoiced.
const getSalesOrderLink = async (salesOrderId, currentId) => {
  if (!salesOrderId) {
    return { salesOrderId: undefined, salesOrderNumber: undefined, customerName: undefined };
  }
  const isCurrent = String(salesOrderId) === String(currentId);
  const salesOrder = mongoose.Types.ObjectId.isValid(salesOrderId)
    ? await SalesOrder.findById(salesOrderId).select('salesOrderNumber customerInfo.name invoiceId').lean()
    : null;
  if (!salesOrder) {
    if (isCurrent) return {};
    throw new BadRequestError('The selected sales order was not found');
  }
  if (salesOrder.invoiceId && !isCurrent) {
    throw new BadRequestError(`Sales order ${salesOrder.salesOrderNumber} is already invoiced`);
  }
  return {
    salesOrderId: salesOrder._id,
    salesOrderNumber: salesOrder.salesOrderNumber,
    customerName: salesOrder.customerInfo.name
  };
};

// The details from the add/edit form, ready to be saved
const buildDetails = async (body, currentSalesOrderId) => ({
  ...pick(body, [
    'orderDate', 'supplierReference', 'orderAmount', 'exchangeRate', 'paidAmount', 'notes'
  ]),
  status: body.status || 'ordered',
  currency: body.currency || 'USD',
  paymentStatus: body.paymentStatus || 'unpaid',
  supplier: pick(body.supplier, ['name', 'contactPerson', 'phone', 'email', 'address']),
  shipping: pick(body.shipping, SHIPPING_FIELDS),
  items: (Array.isArray(body.items) ? body.items : []).map((item) =>
    pick(item, ['name', 'details', 'unitPrice', 'orderedQuantity', ...RECEIVED_FIELDS])),
  ...(await getSalesOrderLink(body.salesOrderId, currentSalesOrderId))
});

// Loads a purchase order for a change that was based on the given version (__v)
const findForChange = async (id, version) => {
  const procurement = mongoose.Types.ObjectId.isValid(id) ? await Procurement.findById(id) : null;
  if (!procurement) throw new BadRequestError('Purchase order not found');
  if (procurement.__v !== version) {
    throw new ConflictError('This purchase order was changed by someone else after you opened it. Refresh the page and try again.');
  }
  return procurement;
};

const saveChange = async (procurement, user) => {
  procurement.lastEditedBy = user.fullName;
  procurement.lastEditedAt = new Date();
  await procurement.save();
};

// @desc    Save a purchase order. Does not affect the inventory.
// @route   POST /api/procurements
// @body    { items: [{ name, orderedQuantity, details?, unitPrice? }], ...optional details }
// @access  Private (requires logged-in user)
const createProcurement = async (req, res) => {
  try {
    const procurement = new Procurement({
      procurementNumber: 'PENDING', // replaced below, once everything else is valid
      ...(await buildDetails(req.body || {})),
      createdBy: toUserRef(req.user)
    });

    // Validate first so that rejected requests don't use up a number
    await procurement.validate();
    procurement.procurementNumber = await generateDocumentNumber('procurement', 'PO');
    await procurement.save();

    res.status(201).json({
      success: true,
      message: 'Purchase order saved successfully',
      data: procurement
    });
  } catch (error) {
    sendError(res, error, 'Failed to save purchase order');
  }
};

// @desc    Get purchase orders (newest first) with pagination, search and status filter
// @route   GET /api/procurements?page=1&limit=10&search=&status=
// @access  Private (requires logged-in user)
const getAllProcurements = async (req, res) => {
  try {
    const { status } = req.query;
    const filter = PROCUREMENT_STATUSES.includes(status) ? { status } : {};
    res.json(await listDocuments(Procurement, SEARCH_FIELDS, req.query, filter));
  } catch (error) {
    sendError(res, error, 'Failed to fetch purchase orders');
  }
};

// @desc    Get the summary numbers shown above the purchase orders list
// @route   GET /api/procurements/stats
// @access  Private (requires logged-in user)
const getProcurementStats = async (req, res) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [openCount, shippedCount, lateCount, notFullyPaidCount] = await Promise.all([
      Procurement.countDocuments({ status: { $nin: ['received', 'cancelled'] } }),
      Procurement.countDocuments({ status: 'shipped' }),
      Procurement.countDocuments({
        status: { $in: NOT_RECEIVED_STATUSES },
        'shipping.expectedArrivalDate': { $lt: startOfToday }
      }),
      Procurement.countDocuments({ status: { $ne: 'cancelled' }, paymentStatus: { $ne: 'paid' } })
    ]);

    res.json({ success: true, data: { openCount, shippedCount, lateCount, notFullyPaidCount } });
  } catch (error) {
    sendError(res, error, 'Failed to fetch purchase order stats');
  }
};

// @desc    Get the choices for the add/edit form: sales orders that are not
//          invoiced yet, and the suppliers used before (latest details of each)
// @route   GET /api/procurements/form-options
// @access  Private (requires logged-in user)
const getFormOptions = async (req, res) => {
  try {
    const [salesOrders, suppliers] = await Promise.all([
      SalesOrder.find({ invoiceId: { $exists: false } })
        .select('salesOrderNumber customerInfo.name items.name items.quantity')
        .sort({ createdAt: -1 })
        .lean(),
      Procurement.aggregate([
        { $match: { 'supplier.name': { $nin: ['', null] } } },
        { $sort: { createdAt: -1 } },
        { $group: { _id: { $toLower: '$supplier.name' }, supplier: { $first: '$supplier' } } },
        { $sort: { _id: 1 } },
        { $replaceRoot: { newRoot: '$supplier' } }
      ])
    ]);

    res.json({
      success: true,
      data: {
        salesOrders: salesOrders.map(({ _id, salesOrderNumber, customerInfo, items }) => ({
          _id,
          salesOrderNumber,
          customerName: customerInfo.name,
          items: items.map(({ name, quantity }) => ({ name, quantity }))
        })),
        suppliers
      }
    });
  } catch (error) {
    sendError(res, error, 'Failed to fetch the form options');
  }
};

// @desc    Edit a purchase order. The number and creator stay the same.
// @route   PUT /api/procurements/:id
// @body    { version, ...same as create }
//          version: __v of the purchase order the edit was based on
// @access  Private (requires logged-in user)
const updateProcurement = async (req, res) => {
  try {
    const body = req.body || {};
    const procurement = await findForChange(req.params.id, body.version);
    procurement.set(await buildDetails(body, procurement.salesOrderId));
    await saveChange(procurement, req.user);

    res.json({
      success: true,
      message: 'Purchase order updated successfully',
      data: procurement
    });
  } catch (error) {
    sendError(res, error, 'Failed to update purchase order');
  }
};

// @desc    Change the status, along with the shipping details and what was received
// @route   PATCH /api/procurements/:id/status
// @body    { version, status, shipping?: { ...only the fields to change },
//            items?: [{ _id, receivedQuantity, condition, conditionNotes }] }
// @access  Private (requires logged-in user)
const updateStatus = async (req, res) => {
  try {
    const { version, status, shipping = {}, items = [] } = req.body || {};
    if (!PROCUREMENT_STATUSES.includes(status)) throw new BadRequestError('Select a valid status');

    const procurement = await findForChange(req.params.id, version);
    procurement.status = status;
    SHIPPING_FIELDS.filter((field) => field in shipping).forEach((field) => {
      procurement.shipping[field] = orUndefined(shipping[field]);
    });
    items.forEach((received) => {
      const item = procurement.items.id(received._id);
      if (!item) throw new BadRequestError('One of the machines is not on this purchase order');
      item.set(pick(received, RECEIVED_FIELDS));
    });
    await saveChange(procurement, req.user);

    res.json({
      success: true,
      message: 'Status updated successfully',
      data: procurement
    });
  } catch (error) {
    sendError(res, error, 'Failed to update the status');
  }
};

module.exports = {
  createProcurement,
  getAllProcurements,
  getProcurementStats,
  getFormOptions,
  updateProcurement,
  updateStatus
};
