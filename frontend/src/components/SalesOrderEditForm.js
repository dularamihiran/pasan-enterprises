import { useState } from 'react';
import { TrashIcon } from '@heroicons/react/24/outline';
import SalesDocumentForm, { cardClass } from './SalesDocumentForm';
import PaymentMethodFields from './PaymentMethodFields';
import { formatDateTime } from './SalesDocumentList';
import { salesOrderAPI } from '../services/apiService';
import { formatCurrency, toNumber } from '../utils/documentTotals';
import { dateInputToISO, toDateInputValue } from '../utils/delivery';

const labelClass = 'block text-sm font-medium text-slate-700 mb-2';
const fieldClass = 'w-full px-3 py-2 border border-slate-300 rounded-lg bg-white/50';

// Edit form for a sales order that is not invoiced yet. New payments are added
// from the list; here the recorded ones can be corrected or removed.
// Calls onSaved(updatedSalesOrder) after saving.
const SalesOrderEditForm = ({ salesOrder, onBack, onSaved }) => {
  // `index` tells the server which recorded payment each row belongs to
  const [payments, setPayments] = useState(() => salesOrder.payments.map((payment, index) => ({
    index,
    date: payment.date,
    recordedBy: payment.recordedBy,
    amount: payment.amount,
    paymentMethod: payment.method,
    chequeNumber: payment.chequeNumber || ''
  })));
  const [dueDate, setDueDate] = useState(toDateInputValue(salesOrder.dueDate));
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(toDateInputValue(salesOrder.expectedDeliveryDate));

  const paid = Math.round(payments.reduce((sum, payment) => sum + toNumber(payment.amount), 0) * 100) / 100;

  const updatePayment = (index, changes) =>
    setPayments(payments.map((payment) => (payment.index === index ? { ...payment, ...changes } : payment)));

  const validateSections = (totals) => {
    if (payments.some((payment) => toNumber(payment.amount) <= 0)) {
      return 'Payment amounts must be greater than 0. Remove the payment if it was not received.';
    }
    if (payments.some((payment) => payment.paymentMethod === 'cheque' && !payment.chequeNumber.trim())) {
      return 'Please enter the cheque number';
    }
    if (paid > Math.round(totals.finalTotal * 100) / 100) {
      return `The recorded payments (${formatCurrency(paid)}) are more than the final total (${formatCurrency(totals.finalTotal)})`;
    }
    return '';
  };

  const handleSave = async (details) => {
    const response = await salesOrderAPI.update(salesOrder._id, {
      ...details,
      version: salesOrder.__v,
      payments: payments.map(({ index, amount, paymentMethod, chequeNumber }) => ({
        index, amount: toNumber(amount), paymentMethod, chequeNumber
      })),
      dueDate: dateInputToISO(dueDate),
      expectedDeliveryDate: dateInputToISO(expectedDeliveryDate)
    });
    onSaved(response.data.data);
  };

  return (
    <SalesDocumentForm
      isEditing
      title={`Edit Sales Order ${salesOrder.salesOrderNumber}`}
      subtitle="Selected serial numbers stay reserved for this order. Deselect a serial number to free it."
      documentName="sales order"
      backLabel="Back to Sales Orders"
      itemsTitle="Sales Order Items"
      defaultVatPercentage={0}
      sourceDocument={salesOrder}
      validateSections={validateSections}
      onBack={onBack}
      onSave={handleSave}
    >
      {(totals) => (
        <div className={`${cardClass} mb-6`}>
          <h3 className="text-lg sm:text-xl font-bold text-slate-800 mb-4">Payments & Delivery</h3>

          {payments.length === 0 ? (
            <p className="text-sm text-slate-500 mb-4">No payments recorded. Use Add Payment on the Sales Orders page to record one.</p>
          ) : (
            <div className="space-y-4 mb-4">
              {payments.map((payment) => (
                <div key={payment.index} className="border border-slate-200 rounded-lg p-4 bg-white/50">
                  <div className="flex items-center justify-between mb-3 text-sm text-slate-600">
                    <span>{formatDateTime(payment.date)} • by {payment.recordedBy}</span>
                    <button
                      type="button"
                      onClick={() => setPayments(payments.filter(({ index }) => index !== payment.index))}
                      aria-label={`Remove payment of ${formatCurrency(toNumber(payment.amount))}`}
                      className="text-red-500 hover:text-red-700"
                    >
                      <TrashIcon className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label htmlFor={`edit-payment-${payment.index}-amount`} className={labelClass}>Amount (Rs.)</label>
                      <input
                        id={`edit-payment-${payment.index}-amount`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={payment.amount}
                        onChange={(e) => updatePayment(payment.index, { amount: e.target.value })}
                        className={fieldClass}
                      />
                    </div>
                    <PaymentMethodFields
                      idPrefix={`edit-payment-${payment.index}`}
                      value={{ paymentMethod: payment.paymentMethod, chequeNumber: payment.chequeNumber }}
                      onChange={(value) => updatePayment(payment.index, value)}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="edit-due-date" className={labelClass}>Payment Due Date (Optional)</label>
              <input id="edit-due-date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="edit-delivery-date" className={labelClass}>Expected Delivery Date (Optional)</label>
              <input
                id="edit-delivery-date"
                type="date"
                value={expectedDeliveryDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-200 space-y-1 text-slate-700">
            <div className="flex justify-between"><span>Total paid:</span><span>{formatCurrency(paid)}</span></div>
            <div className="flex justify-between"><span>Balance to be paid:</span>
              <span className="font-bold">{formatCurrency(Math.max(0, totals.finalTotal - paid))}</span>
            </div>
          </div>
        </div>
      )}
    </SalesDocumentForm>
  );
};

export default SalesOrderEditForm;
