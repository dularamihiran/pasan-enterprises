const ProformaInvoice = require('../models/ProformaInvoice');
const { findOrCreateCustomer } = require('./customersController');
const { BadRequestError } = require('../utils/errors');
const {
  generateDocumentNumber,
  buildSalesDocument,
  toUserRef,
  listSalesDocuments,
  sendError
} = require('../utils/salesDocuments');

// @desc    Create (save) a new proforma invoice. Does not affect stock.
// @route   POST /api/proforma-invoices
// @access  Private (requires logged-in user)
const createProformaInvoice = async (req, res) => {
  try {
    const body = req.body || {};
    if (!String(body.termsAndConditions || '').trim()) {
      throw new BadRequestError('Terms and conditions are required');
    }

    const proforma = new ProformaInvoice({
      proformaNumber: 'PENDING', // replaced below, once everything else is valid
      ...(await buildSalesDocument(body)),
      createdBy: toUserRef(req.user),
      termsAndConditions: body.termsAndConditions
    });

    // Validate first so that rejected requests don't use up a number
    await proforma.validate();

    // Save a new customer to the customers collection (or update the existing
    // one), same as when processing a sale
    const customer = await findOrCreateCustomer(proforma.customerInfo);
    proforma.customerId = customer._id;

    proforma.proformaNumber = await generateDocumentNumber('proformaInvoice', 'PI');
    await proforma.save();

    res.status(201).json({
      success: true,
      message: 'Proforma invoice saved successfully',
      data: proforma
    });
  } catch (error) {
    sendError(res, error, 'Failed to save proforma invoice');
  }
};

// @desc    Get proforma invoices (newest first) with pagination and search
// @route   GET /api/proforma-invoices?page=1&limit=10&search=
// @access  Private (requires logged-in user)
const getAllProformaInvoices = async (req, res) => {
  try {
    res.json(await listSalesDocuments(ProformaInvoice, ['proformaNumber', 'salesOrderNumber'], req.query));
  } catch (error) {
    sendError(res, error, 'Failed to fetch proforma invoices');
  }
};

// @desc    Get the summary numbers shown above the proforma invoices list
// @route   GET /api/proforma-invoices/stats
// @access  Private (requires logged-in user)
const getProformaInvoiceStats = async (req, res) => {
  try {
    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    const [thisMonthCount, convertedCount, [awaiting]] = await Promise.all([
      ProformaInvoice.countDocuments({ createdAt: { $gte: startOfMonth } }),
      ProformaInvoice.countDocuments({ salesOrderId: { $exists: true } }),
      ProformaInvoice.aggregate([
        { $match: { salesOrderId: { $exists: false } } },
        { $group: { _id: null, count: { $sum: 1 }, value: { $sum: '$finalTotal' } } }
      ])
    ]);

    res.json({
      success: true,
      data: {
        thisMonthCount,
        convertedCount,
        awaitingCount: awaiting?.count || 0,
        awaitingValue: awaiting?.value || 0
      }
    });
  } catch (error) {
    sendError(res, error, 'Failed to fetch proforma invoice stats');
  }
};

module.exports = {
  createProformaInvoice,
  getAllProformaInvoices,
  getProformaInvoiceStats
};
