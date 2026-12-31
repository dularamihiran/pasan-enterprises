const mongoose = require('mongoose');
const { salesDocumentFields } = require('./shared/salesDocumentFields');

const PAYMENT_METHODS = ['cash', 'bank transfer', 'cheque'];

const round2 = (num) => Math.round(num * 100) / 100;

const paymentSchema = new mongoose.Schema({
  amount: {
    type: Number,
    required: true,
    min: [0.01, 'Payment amount must be greater than 0']
  },
  method: {
    type: String,
    enum: PAYMENT_METHODS,
    required: true
  },
  chequeNumber: {
    type: String,
    trim: true
  },
  date: {
    type: Date,
    default: Date.now
  },
  // Full name of the user who recorded the payment
  recordedBy: {
    type: String,
    required: true,
    trim: true
  }
}, { _id: false });

// An accepted order that is not delivered/invoiced yet. Collects the advance
// and later payments, and reserves its serial numbers (see
// utils/serialReservations.js). Does not affect stock or revenue: that happens
// when it is converted to an invoice on the Sell Item page (see salesController),
// which can be done before it is fully paid.
const salesOrderSchema = new mongoose.Schema({
  // Format: YYMMM_SO_XXXX (e.g. 26DEC_SO_0001), sequence resets every month
  salesOrderNumber: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  ...salesDocumentFields,
  // The proforma invoice this was converted from, if any
  proformaInvoiceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ProformaInvoice'
  },
  proformaNumber: {
    type: String,
    trim: true
  },
  payments: {
    type: [paymentSchema],
    default: []
  },
  // Derived from payments before every save
  paidAmount: { type: Number, default: 0, min: 0 },
  remainingAmount: { type: Number, default: 0, min: 0 },
  paymentStatus: {
    type: String,
    enum: ['pending', 'partial', 'full'],
    default: 'pending'
  },
  // When the full amount is due (partial payments only)
  dueDate: { type: Date },
  expectedDeliveryDate: { type: Date },
  // Set once this sales order has been converted to an invoice (PastOrder)
  invoiceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PastOrder'
  },
  invoiceNumber: {
    type: String,
    trim: true
  },
  invoicedAt: { type: Date },
  // Last change made with the edit form
  lastEditedBy: { type: String, trim: true },
  lastEditedAt: { type: Date }
}, {
  timestamps: true, // createdAt / updatedAt
  // Two payments saved at the same moment must not overwrite each other
  optimisticConcurrency: true
});

salesOrderSchema.index({ createdAt: -1 });

salesOrderSchema.pre('validate', function(next) {
  this.paidAmount = round2(this.payments.reduce((sum, payment) => sum + payment.amount, 0));
  this.remainingAmount = round2(Math.max(0, this.finalTotal - this.paidAmount));
  this.paymentStatus = this.remainingAmount === 0 ? 'full' : (this.paidAmount > 0 ? 'partial' : 'pending');
  next();
});

module.exports = mongoose.model('SalesOrder', salesOrderSchema);
module.exports.PAYMENT_METHODS = PAYMENT_METHODS;
