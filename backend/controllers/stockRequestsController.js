const mongoose = require('mongoose');
const StockRequest = require('../models/StockRequest');
const { BadRequestError, ConflictError } = require('../utils/errors');
const { generateDocumentNumber, toUserRef, listDocuments, sendError } = require('../utils/salesDocuments');

const { STOCK_REQUEST_STATUSES, PRIORITIES } = StockRequest;

const SEARCH_FIELDS = ['requestNumber', 'machineName', 'note', 'createdBy.fullName'];

// The details from the add/edit form
const getDetails = ({ machineName, quantity, priority, note }) => ({
  machineName,
  quantity,
  priority: priority || 'medium',
  note
});

// Loads a request for a change that was based on the given version (__v)
const findForChange = async (id, version) => {
  const stockRequest = mongoose.Types.ObjectId.isValid(id) ? await StockRequest.findById(id) : null;
  if (!stockRequest) throw new BadRequestError('Stock request not found');
  if (stockRequest.__v !== version) {
    throw new ConflictError('This stock request was changed by someone else after you opened it. Refresh the page and try again.');
  }
  return stockRequest;
};

// @desc    Save a new stock request, waiting for approval
// @route   POST /api/stock-requests
// @body    { machineName, quantity, priority?, note? }
// @access  Private (requires logged-in user)
const createStockRequest = async (req, res) => {
  try {
    const stockRequest = new StockRequest({
      requestNumber: 'PENDING', // replaced below, once everything else is valid
      ...getDetails(req.body || {}),
      createdBy: toUserRef(req.user)
    });

    // Validate first so that rejected requests don't use up a number
    await stockRequest.validate();
    stockRequest.requestNumber = await generateDocumentNumber('stock-request', 'SR');
    await stockRequest.save();

    res.status(201).json({
      success: true,
      message: 'Stock request saved successfully',
      data: stockRequest
    });
  } catch (error) {
    sendError(res, error, 'Failed to save stock request');
  }
};

// @desc    Get stock requests (newest first) with pagination, search and filters
// @route   GET /api/stock-requests?page=1&limit=10&search=&status=&priority=
// @access  Private (requires logged-in user)
const getAllStockRequests = async (req, res) => {
  try {
    const { status, priority } = req.query;
    const filter = {};
    if (STOCK_REQUEST_STATUSES.includes(status)) filter.status = status;
    if (PRIORITIES.includes(priority)) filter.priority = priority;
    res.json(await listDocuments(StockRequest, SEARCH_FIELDS, req.query, filter));
  } catch (error) {
    sendError(res, error, 'Failed to fetch stock requests');
  }
};

// @desc    Get the summary numbers shown above the stock requests list
// @route   GET /api/stock-requests/stats
// @access  Private (requires logged-in user)
const getStockRequestStats = async (req, res) => {
  try {
    const [pendingCount, approvedCount, urgentCount, orderedCount] = await Promise.all([
      StockRequest.countDocuments({ status: 'pending' }),
      StockRequest.countDocuments({ status: 'approved' }),
      StockRequest.countDocuments({ status: { $in: ['pending', 'approved'] }, priority: 'urgent' }),
      StockRequest.countDocuments({ status: 'ordered' })
    ]);

    res.json({ success: true, data: { pendingCount, approvedCount, urgentCount, orderedCount } });
  } catch (error) {
    sendError(res, error, 'Failed to fetch stock request stats');
  }
};

// @desc    Edit a stock request that is still pending, so that what was approved
//          can't change afterwards
// @route   PUT /api/stock-requests/:id
// @body    { version, ...same as create }
//          version: __v of the request the edit was based on
// @access  Private (requires logged-in user)
const updateStockRequest = async (req, res) => {
  try {
    const body = req.body || {};
    const stockRequest = await findForChange(req.params.id, body.version);
    if (stockRequest.status !== 'pending') {
      throw new BadRequestError('Only pending stock requests can be edited');
    }
    stockRequest.set(getDetails(body));
    await stockRequest.save();

    res.json({
      success: true,
      message: 'Stock request updated successfully',
      data: stockRequest
    });
  } catch (error) {
    sendError(res, error, 'Failed to update stock request');
  }
};

// @desc    Change the status, or only add a note to the current one
// @route   PATCH /api/stock-requests/:id/status
// @body    { version, status, note? }
// @access  Private (requires logged-in user)
const updateStatus = async (req, res) => {
  try {
    const { version, status, note } = req.body || {};
    if (!STOCK_REQUEST_STATUSES.includes(status)) throw new BadRequestError('Select a valid status');

    const stockRequest = await findForChange(req.params.id, version);
    if (status === stockRequest.status && !String(note || '').trim()) {
      throw new BadRequestError('Select a different status or enter a note');
    }
    stockRequest.status = status;
    stockRequest.statusHistory.push({ status, note, changedBy: req.user.fullName });
    await stockRequest.save();

    res.json({
      success: true,
      message: 'Status updated successfully',
      data: stockRequest
    });
  } catch (error) {
    sendError(res, error, 'Failed to update the status');
  }
};

module.exports = {
  createStockRequest,
  getAllStockRequests,
  getStockRequestStats,
  updateStockRequest,
  updateStatus
};
