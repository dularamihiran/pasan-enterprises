const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const {
  createSalesOrder,
  getAllSalesOrders,
  updateSalesOrder,
  addPayment
} = require('../controllers/salesOrdersController');

// @route   GET /api/sales-orders
// @desc    List saved sales orders (paginated, searchable)
// @access  Private
router.get('/', authenticateToken, getAllSalesOrders);

// @route   POST /api/sales-orders
// @desc    Save a new sales order, optionally from a proforma invoice
// @access  Private
router.post('/', authenticateToken, createSalesOrder);

// @route   PUT /api/sales-orders/:id
// @desc    Edit a sales order that is not invoiced yet
// @access  Private
router.put('/:id', authenticateToken, updateSalesOrder);

// @route   POST /api/sales-orders/:id/payments
// @desc    Record a payment towards a sales order
// @access  Private
router.post('/:id/payments', authenticateToken, addPayment);

module.exports = router;
