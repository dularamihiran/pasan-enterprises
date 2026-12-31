const mongoose = require('mongoose');
const Quotation = require('../models/Quotation');
const { calculateDocumentTotals } = require('../utils/documentTotals');

// @desc    Create (save) a new quotation
// @route   POST /api/quotations
// @access  Private (requires logged-in user)
const createQuotation = async (req, res) => {
  try {
    const { customerInfo = {}, items = [], extras = [], discountAmount = 0 } = req.body;

    // ---- Validation ----
    const errors = [];
    if (!customerInfo.name || !String(customerInfo.name).trim()) {
      errors.push('Customer name is required');
    }
    if (!customerInfo.phone || !String(customerInfo.phone).trim()) {
      errors.push('Customer phone is required');
    }
    if (!Array.isArray(items) || items.length === 0) {
      errors.push('At least one item is required');
    }
    if (errors.length > 0) {
      return res.status(400).json({ success: false, message: errors[0], errors });
    }

    // ---- Build items & recompute totals server-side ----
    const { lines, extras: quotationExtras, totals } = calculateDocumentTotals({ items, extras, discountAmount });

    const quotationItems = items.map((item, index) => ({
      machineId: mongoose.Types.ObjectId.isValid(item.machineId) ? item.machineId : undefined,
      itemId: item.itemId || '',
      name: item.name,
      description: item.extraDescription ?? item.description ?? '',
      ...lines[index]
    }));

    const quotation = await Quotation.create({
      quotationNumber: `QT-${Date.now()}`,
      customerInfo: {
        name: String(customerInfo.name).trim(),
        phone: String(customerInfo.phone).trim(),
        email: customerInfo.email || '',
        nic: customerInfo.nic || '',
        address: customerInfo.address || ''
      },
      items: quotationItems,
      extras: quotationExtras,
      ...totals,
      createdBy: {
        userId: req.user._id,
        fullName: req.user.fullName
      }
    });

    res.status(201).json({
      success: true,
      message: 'Quotation saved successfully',
      data: quotation
    });
  } catch (error) {
    console.error('Error creating quotation:', error);

    if (error.name === 'ValidationError') {
      const errors = Object.values(error.errors).map((e) => e.message);
      return res.status(400).json({ success: false, message: errors[0], errors });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to save quotation',
      error: error.message
    });
  }
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// @desc    Get all quotations (newest first) with pagination and search
// @route   GET /api/quotations?page=1&limit=10&search=
// @access  Private (requires logged-in user)
const getAllQuotations = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const search = (req.query.search || '').trim();

    const query = {};
    if (search) {
      const regex = { $regex: escapeRegex(search), $options: 'i' };
      query.$or = [
        { quotationNumber: regex },
        { 'customerInfo.name': regex },
        { 'customerInfo.phone': regex },
        { 'createdBy.fullName': regex }
      ];
    }

    const [quotations, total] = await Promise.all([
      Quotation.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Quotation.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: quotations,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit))
    });
  } catch (error) {
    console.error('Error fetching quotations:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch quotations',
      error: error.message
    });
  }
};

module.exports = {
  createQuotation,
  getAllQuotations
};
