const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const {
  createProcurement,
  getAllProcurements,
  getProcurementStats,
  getFormOptions,
  updateProcurement,
  updateStatus
} = require('../controllers/procurementsController');

// @route   GET /api/procurements
// @desc    List purchase orders (paginated, searchable, filtered by status)
// @access  Private
router.get('/', authenticateToken, getAllProcurements);

// @route   GET /api/procurements/stats
// @desc    Summary numbers for the stat cards
// @access  Private
router.get('/stats', authenticateToken, getProcurementStats);

// @route   GET /api/procurements/form-options
// @desc    Open sales orders and previous suppliers for the add/edit form
// @access  Private
router.get('/form-options', authenticateToken, getFormOptions);

// @route   POST /api/procurements
// @desc    Save a new purchase order
// @access  Private
router.post('/', authenticateToken, createProcurement);

// @route   PUT /api/procurements/:id
// @desc    Edit a purchase order
// @access  Private
router.put('/:id', authenticateToken, updateProcurement);

// @route   PATCH /api/procurements/:id/status
// @desc    Change the status and record what was received
// @access  Private
router.patch('/:id/status', authenticateToken, updateStatus);

module.exports = router;
