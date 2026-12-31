const mongoose = require('mongoose');

const STOCK_REQUEST_STATUSES = ['pending', 'approved', 'ordered', 'rejected'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

// One entry for every status change or reply, oldest first
const statusChangeSchema = new mongoose.Schema({
  status: { type: String, enum: STOCK_REQUEST_STATUSES, required: true },
  note: {
    type: String,
    trim: true,
    default: '',
    maxlength: [1000, 'Note cannot exceed 1000 characters']
  },
  changedBy: { type: String, required: true, trim: true },
  changedAt: { type: Date, default: Date.now }
}, { _id: false });

// A request to the employee in China to order a machine from the suppliers.
// For reference only: it is not a purchase order, and it is not linked to the
// inventory, procurements or any other section.
const stockRequestSchema = new mongoose.Schema({
  // Format: YYMMM_SR_XXXX (e.g. 27JAN_SR_0001), sequence resets every month
  requestNumber: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  // Free text: not linked to the inventory
  machineName: {
    type: String,
    required: [true, 'Machine name is required'],
    trim: true,
    maxlength: [200, 'Machine name cannot exceed 200 characters']
  },
  quantity: {
    type: Number,
    required: [true, 'Quantity is required'],
    min: [1, 'Quantity must be at least 1'],
    cast: 'Quantity must be a number',
    validate: {
      validator: Number.isInteger,
      message: 'Quantity must be a whole number'
    }
  },
  priority: {
    type: String,
    enum: { values: PRIORITIES, message: 'Select a valid priority' },
    default: 'medium'
  },
  // Purpose of the request, or any other note
  note: {
    type: String,
    trim: true,
    default: '',
    maxlength: [2000, 'Purpose / note cannot exceed 2000 characters']
  },
  status: { type: String, enum: STOCK_REQUEST_STATUSES, default: 'pending' },
  statusHistory: [statusChangeSchema],
  createdBy: {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fullName: { type: String, required: true, trim: true }
  }
}, {
  timestamps: true, // createdAt / updatedAt
  // Two changes saved at the same moment must not overwrite each other
  optimisticConcurrency: true
});

stockRequestSchema.index({ createdAt: -1 });

module.exports = mongoose.model('StockRequest', stockRequestSchema);
module.exports.STOCK_REQUEST_STATUSES = STOCK_REQUEST_STATUSES;
module.exports.PRIORITIES = PRIORITIES;
