const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const {
  createStockRequest,
  getAllStockRequests,
  getStockRequestStats,
  updateStockRequest,
  updateStatus
} = require('../controllers/stockRequestsController');

// @route   GET /api/stock-requests
// @desc    List stock requests (paginated, searchable, filtered by status and priority)
// @access  Private
router.get('/', authenticateToken, getAllStockRequests);

// @route   GET /api/stock-requests/stats
// @desc    Summary numbers for the stat cards
// @access  Private
router.get('/stats', authenticateToken, getStockRequestStats);

// @route   POST /api/stock-requests
// @desc    Save a new stock request
// @access  Private
router.post('/', authenticateToken, createStockRequest);

// @route   PUT /api/stock-requests/:id
// @desc    Edit a pending stock request
// @access  Private
router.put('/:id', authenticateToken, updateStockRequest);

// @route   PATCH /api/stock-requests/:id/status
// @desc    Change the status, with an optional note
// @access  Private
router.patch('/:id/status', authenticateToken, updateStatus);

module.exports = router;
