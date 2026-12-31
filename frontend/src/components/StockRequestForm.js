import { useState } from 'react';
import StockRequestModal, { OptionButtons, fieldClass, labelClass } from './StockRequestModal';
import { PRIORITIES } from '../constants/stockRequests';
import { stockRequestAPI } from '../services/apiService';

// Adds a stock request, or edits the pending `stockRequest`. Calls
// onSaved(stockRequest) after saving.
const StockRequestForm = ({ stockRequest, onClose, onSaved }) => {
  const [form, setForm] = useState({
    machineName: stockRequest?.machineName || '',
    quantity: stockRequest?.quantity ?? 1,
    priority: stockRequest?.priority || 'medium',
    note: stockRequest?.note || ''
  });

  const update = (field, value) => setForm({ ...form, [field]: value });

  const validate = () => {
    if (!form.machineName.trim()) return 'Enter the machine name';
    const quantity = Number(form.quantity);
    return Number.isInteger(quantity) && quantity >= 1 ? '' : 'The quantity must be a whole number of at least 1';
  };

  const save = () => (stockRequest
    ? stockRequestAPI.update(stockRequest._id, { ...form, version: stockRequest.__v })
    : stockRequestAPI.create(form));

  return (
    <StockRequestModal
      title={stockRequest ? 'Edit Stock Request' : 'New Stock Request'}
      subtitle={stockRequest ? stockRequest.requestNumber : 'Request a machine to be ordered from the suppliers in China'}
      submitLabel={stockRequest ? 'Save Changes' : 'Save Request'}
      validate={validate}
      save={save}
      onSaved={onSaved}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:col-span-2">
          <label htmlFor="request-machine" className={labelClass}>Machine Name *</label>
          <input id="request-machine" type="text" autoFocus maxLength={200} value={form.machineName} onChange={(e) => update('machineName', e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label htmlFor="request-quantity" className={labelClass}>Quantity *</label>
          <input id="request-quantity" type="number" min="1" step="1" value={form.quantity} onChange={(e) => update('quantity', e.target.value)} className={fieldClass} />
        </div>
      </div>
      <div>
        <p className={labelClass}>Priority</p>
        <OptionButtons label="Priority" options={PRIORITIES} value={form.priority} onChange={(value) => update('priority', value)} />
      </div>
      <div>
        <label htmlFor="request-note" className={labelClass}>Purpose / Note</label>
        <textarea
          id="request-note"
          rows={4}
          maxLength={2000}
          value={form.note}
          onChange={(e) => update('note', e.target.value)}
          placeholder="e.g. for a customer, low stock, or the model and specifications needed"
          className={fieldClass}
        />
      </div>
    </StockRequestModal>
  );
};

export default StockRequestForm;
