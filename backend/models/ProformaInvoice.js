const mongoose = require('mongoose');
const { salesDocumentFields } = require('./shared/salesDocumentFields');

const proformaInvoiceSchema = new mongoose.Schema({
  // Format: YYMMM_PI_XXXX (e.g. 26DEC_PI_0001), sequence resets every month
  proformaNumber: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  ...salesDocumentFields,
  // One term per line, exactly as agreed on this proforma invoice
  termsAndConditions: {
    type: String,
    required: [true, 'Terms and conditions are required'],
    trim: true,
    maxlength: [5000, 'Terms and conditions cannot exceed 5000 characters']
  },
  // Set once this proforma invoice has been converted to a sales order
  salesOrderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SalesOrder'
  },
  salesOrderNumber: {
    type: String,
    trim: true
  }
}, {
  timestamps: true // createdAt / updatedAt
});

proformaInvoiceSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ProformaInvoice', proformaInvoiceSchema);
