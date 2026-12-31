const mongoose = require('mongoose');
const ProformaInvoice = require('../models/ProformaInvoice');
const Machine = require('../models/Machine');
const Counter = require('../models/Counter');
const { findOrCreateCustomer } = require('./customersController');
const { calculateDocumentTotals } = require('../utils/documentTotals');

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// e.g. 26DEC_PI_0001 - same style as order IDs, with its own monthly sequence
const generateProformaNumber = async () => {
  const now = new Date();
  const prefix = `${String(now.getFullYear()).slice(-2)}${MONTHS[now.getMonth()]}`;
  const seq = await Counter.getNextSequence(`proformaInvoice-${prefix}`);
  return `${prefix}_PI_${String(seq).padStart(4, '0')}`;
};

const normalizeSerials = (serialNumbers) =>
  (Array.isArray(serialNumbers) ? serialNumbers : [])
    .map((sn) => String(sn).trim().toUpperCase())
    .filter(Boolean);

// Serial numbers are optional, but any that are given must be in stock for
// that machine. Returns an error message or null.
const checkSerials = (machine, serials, quantity) => {
  if (serials.length > quantity) {
    return `${machine.name}: ${serials.length} serial numbers selected but the quantity is ${quantity}`;
  }
  if (new Set(serials).size !== serials.length) {
    return `${machine.name}: the same serial number is selected more than once`;
  }
  const available = machine.availableSerialNumbers || [];
  const notAvailable = serials.filter((sn) => !available.includes(sn));
  if (notAvailable.length > 0) {
    return `${machine.name}: serial number(s) not available in stock: ${notAvailable.join(', ')}`;
  }
  return null;
};

// @desc    Create (save) a new proforma invoice. Does not affect stock.
// @route   POST /api/proforma-invoices
// @access  Private (requires logged-in user)
const createProformaInvoice = async (req, res) => {
  try {
    const {
      customerInfo = {},
      items = [],
      extras = [],
      discountAmount = 0,
      termsAndConditions = ''
    } = req.body || {};

    const badRequest = (message) => res.status(400).json({ success: false, message });

    if (!String(customerInfo.name || '').trim()) return badRequest('Customer name is required');
    if (!String(customerInfo.phone || '').trim()) return badRequest('Customer phone is required');
    if (!String(termsAndConditions).trim()) return badRequest('Terms and conditions are required');
    if (!Array.isArray(items) || items.length === 0) return badRequest('At least one item is required');
    if (items.some((item) => !mongoose.Types.ObjectId.isValid(item.machineId))) {
      return badRequest('One or more items have an invalid machine');
    }
    if (new Set(items.map((item) => String(item.machineId))).size !== items.length) {
      return badRequest('The same machine is added more than once');
    }

    const machines = await Machine.find({ _id: { $in: items.map((item) => item.machineId) } })
      .select('itemId name availableSerialNumbers')
      .lean();
    const machinesById = new Map(machines.map((machine) => [String(machine._id), machine]));

    // Totals are always computed on the server
    const { lines, extras: cleanExtras, totals } = calculateDocumentTotals({ items, extras, discountAmount });

    const proformaItems = [];
    for (const [index, item] of items.entries()) {
      const machine = machinesById.get(String(item.machineId));
      if (!machine) {
        return badRequest(`${item.name || 'A selected machine'} no longer exists in the inventory`);
      }

      const serialNumbers = normalizeSerials(item.serialNumbers);
      const serialError = checkSerials(machine, serialNumbers, lines[index].quantity);
      if (serialError) return badRequest(serialError);

      proformaItems.push({
        machineId: machine._id,
        itemId: machine.itemId,
        name: machine.name,
        description: item.description || '',
        serialNumbers,
        ...lines[index]
      });
    }

    const proforma = new ProformaInvoice({
      proformaNumber: 'PENDING', // replaced below, once everything else is valid
      customerInfo: {
        name: customerInfo.name,
        phone: customerInfo.phone,
        email: customerInfo.email || '',
        nic: customerInfo.nic || '',
        address: customerInfo.address || '',
        vatNo: customerInfo.vatNo || ''
      },
      items: proformaItems,
      extras: cleanExtras,
      termsAndConditions,
      ...totals,
      createdBy: {
        userId: req.user._id,
        fullName: req.user.fullName
      }
    });

    // Validate first so that rejected requests don't use up a number
    await proforma.validate();

    // Save a new customer to the customers collection (or update the existing
    // one), same as when processing a sale
    const customer = await findOrCreateCustomer(proforma.customerInfo);
    proforma.customerId = customer._id;

    proforma.proformaNumber = await generateProformaNumber();
    await proforma.save();

    res.status(201).json({
      success: true,
      message: 'Proforma invoice saved successfully',
      data: proforma
    });
  } catch (error) {
    console.error('Error creating proforma invoice:', error);

    if (error.name === 'ValidationError') {
      const errors = Object.values(error.errors).map((e) => e.message);
      return res.status(400).json({ success: false, message: errors[0], errors });
    }

    if (error.code === 11000 && (error.keyPattern?.phone || error.keyPattern?.nic)) {
      const field = error.keyPattern.phone ? 'phone number' : 'NIC';
      return res.status(400).json({
        success: false,
        message: `Another customer already has this ${field}`
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to save proforma invoice',
      error: error.message
    });
  }
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// @desc    Get proforma invoices (newest first) with pagination and search
// @route   GET /api/proforma-invoices?page=1&limit=10&search=
// @access  Private (requires logged-in user)
const getAllProformaInvoices = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const search = String(req.query.search || '').trim();

    const query = {};
    if (search) {
      const regex = { $regex: escapeRegex(search), $options: 'i' };
      query.$or = [
        { proformaNumber: regex },
        { 'customerInfo.name': regex },
        { 'customerInfo.phone': regex },
        { 'items.name': regex },
        { 'items.serialNumbers': regex },
        { 'createdBy.fullName': regex }
      ];
    }

    const [proformas, total] = await Promise.all([
      ProformaInvoice.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ProformaInvoice.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: proformas,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit))
    });
  } catch (error) {
    console.error('Error fetching proforma invoices:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch proforma invoices',
      error: error.message
    });
  }
};

module.exports = {
  createProformaInvoice,
  getAllProformaInvoices
};
