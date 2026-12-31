const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const {
  createProformaInvoice,
  getAllProformaInvoices
} = require('../controllers/proformaInvoicesController');

// @route   GET /api/proforma-invoices
// @desc    List saved proforma invoices (paginated, searchable)
// @access  Private
router.get('/', authenticateToken, getAllProformaInvoices);

// @route   POST /api/proforma-invoices
// @desc    Save a new proforma invoice (creator taken from the logged-in user)
// @access  Private
router.post('/', authenticateToken, createProformaInvoice);

module.exports = router;
