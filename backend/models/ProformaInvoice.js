const mongoose = require('mongoose');

// A machine line on a proforma invoice
const proformaItemSchema = new mongoose.Schema({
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
  // Optional. Informational only: the units are NOT reserved or marked as sold
  serialNumbers: {
    type: [{ type: String, trim: true, uppercase: true }],
    default: []
  },
  // Line amounts (for quantity), derived from unitPrice and vatPercentage
  basePrice: { type: Number, default: 0 },
  vatAmount: { type: Number, default: 0 },
  totalPrice: { type: Number, default: 0 }
}, { _id: false });

const proformaExtraSchema = new mongoose.Schema({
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

const proformaInvoiceSchema = new mongoose.Schema({
  // Format: YYMMM_PI_XXXX (e.g. 26DEC_PI_0001), sequence resets every month
  proformaNumber: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Customer'
  },
  // Customer details as they were when the proforma invoice was created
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
    type: [proformaItemSchema],
    validate: {
      validator: (items) => Array.isArray(items) && items.length > 0,
      message: 'Proforma invoice must contain at least one item'
    }
  },
  extras: {
    type: [proformaExtraSchema],
    default: []
  },
  // One term per line, exactly as agreed on this proforma invoice
  termsAndConditions: {
    type: String,
    required: [true, 'Terms and conditions are required'],
    trim: true,
    maxlength: [5000, 'Terms and conditions cannot exceed 5000 characters']
  },
  subtotal: { type: Number, required: true, min: 0 },
  vatAmount: { type: Number, default: 0, min: 0 },
  discountAmount: { type: Number, default: 0, min: 0 },
  extrasTotal: { type: Number, default: 0, min: 0 },
  finalTotal: { type: Number, required: true, min: 0 },
  // Logged-in user who created the proforma invoice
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
}, {
  timestamps: true // createdAt / updatedAt
});

proformaInvoiceSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ProformaInvoice', proformaInvoiceSchema);
