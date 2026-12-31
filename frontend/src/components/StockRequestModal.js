import { useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { handleApiError } from '../services/apiService';

export const labelClass = 'block text-sm font-medium text-slate-700 mb-1';
export const fieldClass = 'w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-violet-500';

// Row of buttons to choose one of the options: [{ value, label }]
export const OptionButtons = ({ label, options, value, currentValue, onChange }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={value === option.value}
        onClick={() => onChange(option.value)}
        className={`px-3 py-2 text-sm font-medium rounded-lg border ${
          value === option.value
            ? 'bg-violet-600 border-violet-600 text-white'
            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
        }`}
      >
        {option.label}{option.value === currentValue && ' (current)'}
      </button>
    ))}
  </div>
);

// Pop-up form of the Stock Requests page.
//  - validate: () => error message, or '' when the form can be saved
//  - save:     () => API request
//  - onSaved:  (stockRequest) => called after saving
const StockRequestModal = ({ title, subtitle, submitLabel, validate, save, onSaved, onClose, children }) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validate();
    setError(validationError);
    if (validationError) return;

    try {
      setSaving(true);
      const response = await save();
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
        aria-labelledby="stock-request-modal-title"
        onSubmit={handleSubmit}
        noValidate
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-full overflow-y-auto p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="stock-request-modal-title" className="text-xl font-bold text-slate-800">{title}</h2>
            <p className="text-sm text-slate-600 break-words">{subtitle}</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="text-slate-500 hover:text-slate-700">
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>

        {children}

        {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 disabled:opacity-50">
            {saving ? 'Saving...' : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
};

export default StockRequestModal;
