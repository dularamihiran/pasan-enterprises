import { useState } from 'react';
import StockRequestModal, { OptionButtons, fieldClass, labelClass } from './StockRequestModal';
import { STOCK_REQUEST_STATUSES } from '../constants/stockRequests';
import { stockRequestAPI } from '../services/apiService';

// The status a request usually moves to next
const NEXT_STATUS = { pending: 'approved', approved: 'ordered' };

// Changes the status of a request, with an optional note for the person who
// requested it. Calls onSaved(updatedStockRequest).
const StockRequestStatusModal = ({ stockRequest, onClose, onSaved }) => {
  const [status, setStatus] = useState(NEXT_STATUS[stockRequest.status] || stockRequest.status);
  const [note, setNote] = useState('');

  const validate = () =>
    (status === stockRequest.status && !note.trim() ? 'Select a different status or enter a note' : '');

  return (
    <StockRequestModal
      title="Update Status"
      subtitle={`${stockRequest.requestNumber} • ${stockRequest.machineName} × ${stockRequest.quantity}`}
      submitLabel="Save Status"
      validate={validate}
      save={() => stockRequestAPI.updateStatus(stockRequest._id, { version: stockRequest.__v, status, note })}
      onSaved={onSaved}
      onClose={onClose}
    >
      <OptionButtons
        label="Status"
        options={STOCK_REQUEST_STATUSES}
        value={status}
        currentValue={stockRequest.status}
        onChange={setStatus}
      />
      <div>
        <label htmlFor="status-note" className={labelClass}>
          {status === 'rejected' ? 'Reason (optional)' : 'Note (optional)'}
        </label>
        <textarea id="status-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={fieldClass} />
      </div>
    </StockRequestModal>
  );
};

export default StockRequestStatusModal;
