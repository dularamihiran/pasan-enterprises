const mongoose = require('mongoose');
const Machine = require('../models/Machine');
const Counter = require('../models/Counter');
const { calculateDocumentTotals } = require('./documentTotals');
const { BadRequestError, ConflictError } = require('./errors');
const { getSerialsError } = require('./serialReservations');

// Shared logic for creating and listing proforma invoices and sales orders

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// e.g. 26DEC_PI_0001 - same style as order IDs, each type with its own monthly sequence
const generateDocumentNumber = async (type, code) => {
  const now = new Date();
  const prefix = `${String(now.getFullYear()).slice(-2)}${MONTHS[now.getMonth()]}`;
  const seq = await Counter.getNextSequence(`${type}-${prefix}`);
  return `${prefix}_${code}_${String(seq).padStart(4, '0')}`;
};

const normalizeSerials = (serialNumbers) =>
  (Array.isArray(serialNumbers) ? serialNumbers : [])
    .map((sn) => String(sn).trim().toUpperCase())
    .filter(Boolean);

// Serial numbers are optional, but any that are given must be in stock and not
// reserved by another sales order
const checkSerials = (machine, serials, quantity, salesOrderId) => {
  if (serials.length > quantity) {
    throw new BadRequestError(`${machine.name}: ${serials.length} serial numbers selected but the quantity is ${quantity}`);
  }
  if (new Set(serials).size !== serials.length) {
    throw new BadRequestError(`${machine.name}: the same serial number is selected more than once`);
  }
  const serialsError = getSerialsError(machine, serials, salesOrderId);
  if (serialsError) throw new BadRequestError(serialsError);
};

// Checks the request body and returns the customer, items and totals to save.
// Totals are always computed on the server. When editing a sales order, pass its
// ID so that it can keep the serial numbers it has reserved.
const buildSalesDocument = async (body, salesOrderId) => {
  const { customerInfo = {}, items = [], extras = [], discountAmount = 0 } = body;

  if (!String(customerInfo.name || '').trim()) throw new BadRequestError('Customer name is required');
  if (!String(customerInfo.phone || '').trim()) throw new BadRequestError('Customer phone is required');
  if (!Array.isArray(items) || items.length === 0) throw new BadRequestError('At least one item is required');
  if (items.some((item) => !mongoose.Types.ObjectId.isValid(item.machineId))) {
    throw new BadRequestError('One or more items have an invalid machine');
  }
  if (new Set(items.map((item) => String(item.machineId))).size !== items.length) {
    throw new BadRequestError('The same machine is added more than once');
  }

  const machines = await Machine.find({ _id: { $in: items.map((item) => item.machineId) } })
    .select('itemId name availableSerialNumbers reservedSerialNumbers')
    .lean();
  const machinesById = new Map(machines.map((machine) => [String(machine._id), machine]));

  const { lines, extras: cleanExtras, totals } = calculateDocumentTotals({ items, extras, discountAmount });

  const documentItems = items.map((item, index) => {
    const machine = machinesById.get(String(item.machineId));
    if (!machine) {
      throw new BadRequestError(`${item.name || 'A selected machine'} no longer exists in the inventory`);
    }
    const serialNumbers = normalizeSerials(item.serialNumbers);
    checkSerials(machine, serialNumbers, lines[index].quantity, salesOrderId);

    return {
      machineId: machine._id,
      itemId: machine.itemId,
      name: machine.name,
      description: item.description || '',
      serialNumbers,
      ...lines[index]
    };
  });

  return {
    customerInfo: {
      name: customerInfo.name,
      phone: customerInfo.phone,
      email: customerInfo.email || '',
      nic: customerInfo.nic || '',
      address: customerInfo.address || '',
      vatNo: customerInfo.vatNo || ''
    },
    items: documentItems,
    extras: cleanExtras,
    ...totals
  };
};

// The logged-in user, as stored on documents
const toUserRef = (user) => ({ userId: user._id, fullName: user.fullName });

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Newest first, with pagination and search over the given fields. `filter` limits
// which documents are listed.
const listDocuments = async (Model, searchFields, { page, limit, search }, filter = {}) => {
  const pageNumber = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
  const term = String(search || '').trim();

  const query = { ...filter };
  if (term) {
    const regex = { $regex: escapeRegex(term), $options: 'i' };
    query.$or = searchFields.map((field) => ({ [field]: regex }));
  }

  const [data, total] = await Promise.all([
    Model.find(query).sort({ createdAt: -1 }).skip((pageNumber - 1) * pageSize).limit(pageSize).lean(),
    Model.countDocuments(query)
  ]);

  return { success: true, data, total, page: pageNumber, pages: Math.max(1, Math.ceil(total / pageSize)) };
};

const listSalesDocuments = (Model, searchFields, params) =>
  listDocuments(Model, [
    ...searchFields,
    'customerInfo.name',
    'customerInfo.phone',
    'items.name',
    'items.serialNumbers',
    'createdBy.fullName'
  ], params);

// Sends the right response for an error thrown while handling a request
const sendError = (res, error, message) => {
  if (error instanceof BadRequestError) {
    return res.status(400).json({ success: false, message: error.message });
  }
  if (error.name === 'ValidationError') {
    const errors = Object.values(error.errors).map((e) => e.message);
    return res.status(400).json({ success: false, message: errors[0], errors });
  }
  if (error.code === 11000 && (error.keyPattern?.phone || error.keyPattern?.nic)) {
    const field = error.keyPattern.phone ? 'phone number' : 'NIC';
    return res.status(400).json({ success: false, message: `Another customer already has this ${field}` });
  }
  if (error instanceof ConflictError || error.name === 'VersionError') {
    return res.status(409).json({
      success: false,
      message: error instanceof ConflictError
        ? error.message
        : 'This was changed by someone else at the same time. Please refresh and try again.'
    });
  }

  console.error(`${message}:`, error);
  return res.status(500).json({ success: false, message, error: error.message });
};

module.exports = {
  generateDocumentNumber,
  buildSalesDocument,
  toUserRef,
  listDocuments,
  listSalesDocuments,
  sendError
};
