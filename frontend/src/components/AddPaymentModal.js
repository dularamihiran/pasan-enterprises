import { useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import PaymentMethodFields from './PaymentMethodFields';
import { salesOrderAPI, handleApiError } from '../services/apiService';
import { formatCurrency, toNumber } from '../utils/documentTotals';

// Records a payment towards a sales order. Calls onSaved(updatedSalesOrder).
const AddPaymentModal = ({ salesOrder, onClose, onSaved }) => {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState({ paymentMethod: 'cash', chequeNumber: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const value = toNumber(amount);
    if (value <= 0) {
      setError('Enter the amount that was paid');
      return;
    }
    if (value > salesOrder.remainingAmount) {
      setError(`The amount cannot be more than the balance (${formatCurrency(salesOrder.remainingAmount)})`);
      return;
    }
    if (method.paymentMethod === 'cheque' && !method.chequeNumber.trim()) {
      setError('Enter the cheque number');
      return;
    }

    try {
      setSaving(true);
      setError('');
      const response = await salesOrderAPI.addPayment(salesOrder._id, { amount: value, ...method });
      onSaved(response.data.data);
    } catch (err) {
      setError(err.userMessage || handleApiError(err).message);
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-payment-title"
        onSubmit={handleSubmit}
        noValidate
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 id="add-payment-title" className="text-xl font-bold text-slate-800">Add Payment</h2>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="text-slate-500 hover:text-slate-700">
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>

        <div className="bg-slate-50 rounded-lg p-3 text-sm text-slate-600 space-y-1">
          <p className="font-medium text-slate-900">{salesOrder.salesOrderNumber} • {salesOrder.customerInfo.name}</p>
          <div className="flex justify-between"><span>Total:</span><span>{formatCurrency(salesOrder.finalTotal)}</span></div>
          <div className="flex justify-between"><span>Already paid:</span><span>{formatCurrency(salesOrder.paidAmount)}</span></div>
          <div className="flex justify-between font-medium text-orange-700"><span>Balance:</span><span>{formatCurrency(salesOrder.remainingAmount)}</span></div>
        </div>

        <div>
          <div className="flex justify-between mb-2">
            <label htmlFor="payment-amount" className="text-sm font-medium text-slate-700">Amount (Rs.) *</label>
            <button type="button" onClick={() => setAmount(String(salesOrder.remainingAmount))} className="text-sm text-violet-700 hover:text-violet-900">
              Pay full balance
            </button>
          </div>
          <input
            id="payment-amount"
            type="number"
            min="0"
            step="0.01"
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
          />
        </div>
        <PaymentMethodFields idPrefix="payment" value={method} onChange={setMethod} />

        {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 disabled:opacity-50">
            {saving ? 'Saving...' : 'Save Payment'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default AddPaymentModal;
