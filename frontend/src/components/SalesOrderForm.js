import { useState } from 'react';
import SalesDocumentForm, { cardClass } from './SalesDocumentForm';
import PaymentMethodFields from './PaymentMethodFields';
import { salesOrderAPI } from '../services/apiService';
import { formatCurrency, toNumber } from '../utils/documentTotals';
import { dateInputToISO, toDateInputValue } from '../utils/delivery';

const labelClass = 'block text-sm font-medium text-slate-700 mb-2';
const fieldClass = 'w-full px-3 py-2 border border-slate-300 rounded-lg bg-white/50';

// Create form for a sales order, auto-filled when a proforma invoice is given.
// Calls onCreated(savedSalesOrder) after saving.
const SalesOrderForm = ({ proforma, onBack, onCreated }) => {
  const [paymentType, setPaymentType] = useState('partial');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentPeriodDays, setPaymentPeriodDays] = useState('60');
  const [method, setMethod] = useState({ paymentMethod: 'cash', chequeNumber: '' });
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');

  const isPartial = paymentType === 'partial';

  const validatePayment = (totals) => {
    const paid = toNumber(paidAmount);
    if (isPartial && paid < 0) return 'The paid amount cannot be negative';
    if (isPartial && paid >= Math.round(totals.finalTotal * 100) / 100) {
      return 'For partial payments the paid amount must be less than the final total. Use Full Payment instead.';
    }
    if ((!isPartial || paid > 0) && method.paymentMethod === 'cheque' && !method.chequeNumber.trim()) {
      return 'Please enter the cheque number';
    }
    return '';
  };

  const handleSave = async (details) => {
    const response = await salesOrderAPI.create({
      ...details,
      proformaInvoiceId: proforma?._id,
      paymentType,
      paidAmount: toNumber(paidAmount),
      paymentPeriodDays: isPartial ? toNumber(paymentPeriodDays) : 0,
      ...method,
      expectedDeliveryDate: dateInputToISO(expectedDeliveryDate)
    });
    await onCreated(response.data.data);
  };

  return (
    <SalesDocumentForm
      title="Add Sales Order"
      subtitle={proforma
        ? `Filled in from proforma invoice ${proforma.proformaNumber}. Check the details and enter the payment.`
        : 'The sales order number is given automatically when you save'}
      documentName="sales order"
      backLabel="Back to Sales Orders"
      itemsTitle="Sales Order Items"
      defaultVatPercentage={0}
      sourceDocument={proforma}
      sectionsChanged={paidAmount !== '' || expectedDeliveryDate !== ''}
      validateSections={validatePayment}
      onBack={onBack}
      onSave={handleSave}
    >
      {(totals) => (
        <div className={`${cardClass} mb-6`}>
          <h3 className="text-lg sm:text-xl font-bold text-slate-800 mb-4">Payment & Delivery</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="order-payment-type" className={labelClass}>Payment Type</label>
              <select id="order-payment-type" value={paymentType} onChange={(e) => setPaymentType(e.target.value)} className={fieldClass}>
                <option value="partial">Partial Payment (Advance)</option>
                <option value="full">Full Payment</option>
              </select>
            </div>
            {isPartial && (
              <>
                <div>
                  <label htmlFor="order-paid-amount" className={labelClass}>Paid Amount (Rs.)</label>
                  <input
                    id="order-paid-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    className={fieldClass}
                  />
                  <p className="text-xs text-slate-500 mt-1">Leave empty if nothing is paid yet.</p>
                </div>
                <div>
                  <label htmlFor="order-payment-period" className={labelClass}>Payment Period (days)</label>
                  <input
                    id="order-payment-period"
                    type="number"
                    min="0"
                    value={paymentPeriodDays}
                    onChange={(e) => setPaymentPeriodDays(e.target.value)}
                    className={fieldClass}
                  />
                </div>
              </>
            )}
            <PaymentMethodFields idPrefix="order-payment" value={method} onChange={setMethod} />
            <div>
              <label htmlFor="order-delivery-date" className={labelClass}>Expected Delivery Date (Optional)</label>
              <input
                id="order-delivery-date"
                type="date"
                min={toDateInputValue(new Date())}
                value={expectedDeliveryDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                className={fieldClass}
              />
            </div>
          </div>
          <div className="mt-4 pt-4 border-t border-slate-200 flex justify-between text-slate-700">
            <span>Balance to be paid:</span>
            <span className="font-bold">
              {formatCurrency(isPartial ? Math.max(0, totals.finalTotal - toNumber(paidAmount)) : 0)}
            </span>
          </div>
        </div>
      )}
    </SalesDocumentForm>
  );
};

export default SalesOrderForm;
