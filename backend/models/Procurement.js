const mongoose = require('mongoose');

const PROCUREMENT_STATUSES = ['ordered', 'shipped', 'partially_received', 'received', 'cancelled'];
// Nothing has been received yet in these statuses
const NOT_RECEIVED_STATUSES = ['ordered', 'shipped'];
const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid'];
const CURRENCIES = ['USD', 'CNY', 'EUR', 'LKR'];
const SHIPPING_METHODS = ['sea', 'air', 'courier', 'other'];
const ITEM_CONDITIONS = ['good', 'partly_damaged', 'damaged', 'parts_missing', 'wrong_item'];

const text = (label, maxlength = 200) => ({
  type: String,
  trim: true,
  default: '',
  maxlength: [maxlength, `${label} cannot exceed ${maxlength} characters`]
});

const amount = (label) => ({
  type: Number,
  min: [0, `${label} cannot be negative`],
  cast: `${label} must be a number`
});

const count = (label, min) => ({
  type: Number,
  min: [min, `${label} must be at least ${min}`],
  cast: `${label} must be a number`,
  validate: {
    validator: (value) => value == null || Number.isInteger(value),
    message: `${label} must be a whole number`
  }
});

// A machine on the purchase order. Free text: it is not linked to the inventory.
const procurementItemSchema = new mongoose.Schema({
  name: { ...text('Machine name'), required: [true, 'Machine name is required'] },
  details: text('Machine details', 2000),
  // In the currency of the purchase order
  unitPrice: amount('Unit price'),
  orderedQuantity: { ...count('Ordered count', 1), required: [true, 'Ordered count is required'] },
  // Total received so far. Not set until it has been entered.
  receivedQuantity: count('Received count', 0),
  condition: { type: String, enum: ITEM_CONDITIONS },
  conditionNotes: text('Condition notes', 1000)
});

// Record of machines purchased from a supplier abroad. For reference only: it
// never changes the inventory, sales orders or revenue. Everything except the
// machine names and ordered counts is optional and can be filled in later.
const procurementSchema = new mongoose.Schema({
  // Format: YYMMM_PO_XXXX (e.g. 27JAN_PO_0001), sequence resets every month
  procurementNumber: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  status: { type: String, enum: PROCUREMENT_STATUSES, default: 'ordered' },
  orderDate: { type: Date },
  supplier: {
    name: text('Supplier name'),
    contactPerson: text('Contact person'),
    phone: text('Supplier phone'),
    email: text('Supplier email'),
    address: text('Supplier address', 500)
  },
  // The supplier's own invoice or order number
  supplierReference: text('Supplier reference'),
  // The sales order these machines are purchased for, if any
  salesOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesOrder' },
  salesOrderNumber: { type: String, trim: true },
  customerName: { type: String, trim: true },
  items: {
    type: [procurementItemSchema],
    validate: {
      validator: (items) => items.length > 0,
      message: 'At least one machine is required'
    }
  },
  currency: { type: String, enum: CURRENCIES, default: 'USD' },
  orderAmount: amount('Order amount'),
  // Rupees for one unit of the currency
  exchangeRate: amount('Exchange rate'),
  paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'unpaid' },
  // In the currency of the purchase order (partial payments only)
  paidAmount: amount('Paid amount'),
  shipping: {
    method: { type: String, enum: SHIPPING_METHODS },
    company: text('Shipping company'),
    trackingNumber: text('Tracking number'),
    dispatchDate: { type: Date },
    expectedArrivalDate: { type: Date },
    arrivalDate: { type: Date }
  },
  notes: text('Notes', 5000),
  createdBy: {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fullName: { type: String, required: true, trim: true }
  },
  lastEditedBy: { type: String, trim: true },
  lastEditedAt: { type: Date }
}, {
  timestamps: true, // createdAt / updatedAt
  // Two changes saved at the same moment must not overwrite each other
  optimisticConcurrency: true
});

procurementSchema.index({ createdAt: -1 });

// Drop details that don't apply to the chosen status, currency and payment status
procurementSchema.pre('validate', function(next) {
  if (NOT_RECEIVED_STATUSES.includes(this.status)) {
    this.shipping.arrivalDate = undefined;
    this.items.forEach((item) => {
      item.receivedQuantity = undefined;
      item.condition = undefined;
      item.conditionNotes = '';
    });
  }
  if (this.currency === 'LKR') this.exchangeRate = undefined;
  if (this.paymentStatus !== 'partial') this.paidAmount = undefined;
  if (this.orderAmount != null && this.paidAmount > this.orderAmount) {
    this.invalidate('paidAmount', 'The paid amount cannot be more than the order amount');
  }
  next();
});

module.exports = mongoose.model('Procurement', procurementSchema);
module.exports.PROCUREMENT_STATUSES = PROCUREMENT_STATUSES;
module.exports.NOT_RECEIVED_STATUSES = NOT_RECEIVED_STATUSES;
