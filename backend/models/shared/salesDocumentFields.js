const mongoose = require('mongoose');

// Schema fields shared by proforma invoices and sales orders

// A machine line on a sales document
const documentItemSchema = new mongoose.Schema({
  machineId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Machine',
    required: true
  },
  itemId: {
    type: String,
    trim: true
  },
  name: {
    type: String,
    required: [true, 'Item name is required'],
    trim: true
  },
  description: {
    type: String,
    trim: true,
    maxlength: [5000, 'Machine description cannot exceed 5000 characters'],
    default: ''
  },
  quantity: {
    type: Number,
    required: true,
    min: [1, 'Quantity must be at least 1']
  },
  // Agreed unit price (VAT inclusive) - may differ from the inventory price
  unitPrice: {
    type: Number,
    required: true,
    min: [0, 'Unit price cannot be negative']
  },
  vatPercentage: {
    type: Number,
    default: 18,
    min: [0, 'VAT percentage cannot be negative'],
    max: [100, 'VAT percentage cannot exceed 100']
  },
  warrantyMonths: {
    type: Number,
    default: 12,
    min: [0, 'Warranty months cannot be negative']
  },
  // Optional. Reserved by sales orders; informational only on proforma invoices
  serialNumbers: {
    type: [{ type: String, trim: true, uppercase: true }],
    default: []
  },
  // Line amounts (for quantity), derived from unitPrice and vatPercentage
  basePrice: { type: Number, default: 0 },
  vatAmount: { type: Number, default: 0 },
  totalPrice: { type: Number, default: 0 }
}, { _id: false });

const documentExtraSchema = new mongoose.Schema({
  description: {
    type: String,
    required: true,
    trim: true
  },
  amount: {
    type: Number,
    required: true,
    min: [0, 'Extra charge amount cannot be negative']
  }
}, { _id: false });

// Customer, items, totals and creator - identical on every sales document
const salesDocumentFields = {
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Customer'
  },
  // Customer details as they were when the document was created
  customerInfo: {
    name: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true
    },
    phone: {
      type: String,
      required: [true, 'Customer phone is required'],
      trim: true
    },
    email: { type: String, trim: true, default: '' },
    nic: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    vatNo: { type: String, trim: true, default: '' }
  },
  items: {
    type: [documentItemSchema],
    validate: {
      validator: (items) => Array.isArray(items) && items.length > 0,
      message: 'At least one item is required'
    }
  },
  extras: {
    type: [documentExtraSchema],
    default: []
  },
  subtotal: { type: Number, required: true, min: 0 },
  vatAmount: { type: Number, default: 0, min: 0 },
  discountAmount: { type: Number, default: 0, min: 0 },
  extrasTotal: { type: Number, default: 0, min: 0 },
  finalTotal: { type: Number, required: true, min: 0 },
  // Logged-in user who created the document
  createdBy: {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    fullName: {
      type: String,
      required: true,
      trim: true
    }
  }
};

module.exports = { salesDocumentFields };
