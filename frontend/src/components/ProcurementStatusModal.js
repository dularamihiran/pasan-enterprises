import { useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import ProcurementReceivedFields from './ProcurementReceivedFields';
import {
  PROCUREMENT_STATUSES,
  SHIPPING_METHODS,
  applyStatusToItems,
  canHaveReceived,
  getReceivedError
} from '../constants/procurements';
import { procurementAPI, handleApiError } from '../services/apiService';
import { dateInputToISO, toDateInputValue } from '../utils/delivery';

const labelClass = 'block text-sm font-medium text-slate-700 mb-1';
const fieldClass = 'w-full px-3 py-2 border border-slate-300 rounded-lg';

// The status a purchase order usually moves to next
const NEXT_STATUS = { ordered: 'shipped', shipped: 'received', partially_received: 'received' };

// Changes the status of a purchase order, and records the shipping details or
// the received machines that go with it. Calls onSaved(updatedProcurement).
const ProcurementStatusModal = ({ procurement, onClose, onSaved }) => {
  const initialStatus = NEXT_STATUS[procurement.status] || procurement.status;
  const { shipping = {} } = procurement;
  const today = toDateInputValue(new Date());

  const [status, setStatus] = useState(initialStatus);
  const [dispatch, setDispatch] = useState({
    dispatchDate: toDateInputValue(shipping.dispatchDate) || today,
    expectedArrivalDate: toDateInputValue(shipping.expectedArrivalDate),
    method: shipping.method || '',
    company: shipping.company || '',
    trackingNumber: shipping.trackingNumber || ''
  });
  const [arrivalDate, setArrivalDate] = useState(toDateInputValue(shipping.arrivalDate) || today);
  const [items, setItems] = useState(() => applyStatusToItems(procurement.items.map((item) => ({
    _id: item._id,
    name: item.name,
    orderedQuantity: item.orderedQuantity,
    receivedQuantity: item.receivedQuantity ?? '',
    condition: item.condition || '',
    conditionNotes: item.conditionNotes || ''
  })), initialStatus));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isReceiving = status === 'received' || status === 'partially_received';
  const clearsReceived = canHaveReceived(procurement.status) && !canHaveReceived(status);

  const changeStatus = (value) => {
    setStatus(value);
    setItems(applyStatusToItems(items, value));
  };

  const updateDispatch = (field, value) => setDispatch({ ...dispatch, [field]: value });

  const updateItem = (id, changes) =>
    setItems(items.map((item) => (item._id === id ? { ...item, ...changes } : item)));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const receivedError = isReceiving && items.map(getReceivedError).find(Boolean);
    if (receivedError) {
      setError(receivedError);
      return;
    }

    const data = { version: procurement.__v, status };
    if (status === 'shipped') {
      data.shipping = {
        ...dispatch,
        dispatchDate: dateInputToISO(dispatch.dispatchDate),
        expectedArrivalDate: dateInputToISO(dispatch.expectedArrivalDate)
      };
    }
    if (isReceiving) {
      data.shipping = { arrivalDate: dateInputToISO(arrivalDate) };
      data.items = items.map(({ _id, receivedQuantity, condition, conditionNotes }) => ({
        _id, receivedQuantity, condition, conditionNotes
      }));
    }

    try {
      setSaving(true);
      setError('');
      const response = await procurementAPI.updateStatus(procurement._id, data);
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
        aria-labelledby="procurement-status-title"
        onSubmit={handleSubmit}
        noValidate
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-full overflow-y-auto p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 id="procurement-status-title" className="text-xl font-bold text-slate-800">Update Status</h2>
            <p className="text-sm text-slate-600">
              {[procurement.procurementNumber, procurement.supplier?.name].filter(Boolean).join(' • ')}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="text-slate-500 hover:text-slate-700">
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>

        <div role="group" aria-label="Status" className="flex flex-wrap gap-2">
          {PROCUREMENT_STATUSES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => changeStatus(value)}
              className={`px-3 py-2 text-sm font-medium rounded-lg border ${
                status === value
                  ? 'bg-violet-600 border-violet-600 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}{value === procurement.status && ' (current)'}
            </button>
          ))}
        </div>

        {clearsReceived && (
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            The received counts, conditions and arrival date will be cleared.
          </p>
        )}

        {status === 'shipped' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="status-dispatch-date" className={labelClass}>Dispatch Date</label>
              <input id="status-dispatch-date" type="date" value={dispatch.dispatchDate} onChange={(e) => updateDispatch('dispatchDate', e.target.value)} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="status-expected-date" className={labelClass}>Expected Arrival Date</label>
              <input id="status-expected-date" type="date" value={dispatch.expectedArrivalDate} onChange={(e) => updateDispatch('expectedArrivalDate', e.target.value)} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="status-method" className={labelClass}>Shipping Method</label>
              <select id="status-method" value={dispatch.method} onChange={(e) => updateDispatch('method', e.target.value)} className={fieldClass}>
                <option value="">Not selected</option>
                {SHIPPING_METHODS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="status-company" className={labelClass}>Shipping Company</label>
              <input id="status-company" type="text" maxLength={200} value={dispatch.company} onChange={(e) => updateDispatch('company', e.target.value)} className={fieldClass} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="status-tracking" className={labelClass}>Tracking / Container / BL Number</label>
              <input id="status-tracking" type="text" maxLength={200} value={dispatch.trackingNumber} onChange={(e) => updateDispatch('trackingNumber', e.target.value)} className={fieldClass} />
            </div>
          </div>
        )}

        {isReceiving && (
          <>
            <div className="sm:w-1/2">
              <label htmlFor="status-arrival-date" className={labelClass}>Arrival Date</label>
              <input id="status-arrival-date" type="date" value={arrivalDate} onChange={(e) => setArrivalDate(e.target.value)} className={fieldClass} />
            </div>
            <div className="space-y-3">
              {items.map((item) => (
                <div key={item._id} className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="flex justify-between gap-4 mb-2 text-sm">
                    <span className="font-medium text-slate-900 break-words min-w-0">{item.name}</span>
                    <span className="text-slate-600 whitespace-nowrap">Ordered: {item.orderedQuantity}</span>
                  </div>
                  <ProcurementReceivedFields
                    idPrefix={`status-${item._id}`}
                    item={item}
                    onChange={(changes) => updateItem(item._id, changes)}
                  />
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500">This is only a record. Add the machines to the stock on the Add Inventory page.</p>
          </>
        )}

        {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 disabled:opacity-50">
            {saving ? 'Saving...' : 'Save Status'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default ProcurementStatusModal;
