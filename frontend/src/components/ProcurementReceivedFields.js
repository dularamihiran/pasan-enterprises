import { ITEM_CONDITIONS, getCountDifference } from '../constants/procurements';

const labelClass = 'block text-xs font-medium text-slate-700 mb-1';
const fieldClass = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white';

// Received count and condition of one machine on a purchase order
const ProcurementReceivedFields = ({ idPrefix, item, onChange }) => {
  const difference = getCountDifference(item);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div>
        <label htmlFor={`${idPrefix}-received`} className={labelClass}>Received Count (Total)</label>
        <input
          id={`${idPrefix}-received`}
          type="number"
          min="0"
          step="1"
          value={item.receivedQuantity}
          onChange={(e) => onChange({ receivedQuantity: e.target.value, isAutoFilled: false })}
          className={fieldClass}
        />
        {difference && <p className="text-xs text-amber-700 mt-1">{difference}</p>}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-condition`} className={labelClass}>Condition</label>
        <select
          id={`${idPrefix}-condition`}
          value={item.condition}
          onChange={(e) => onChange({ condition: e.target.value })}
          className={fieldClass}
        >
          <option value="">Not checked</option>
          {ITEM_CONDITIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-condition-notes`} className={labelClass}>Condition Notes</label>
        <input
          id={`${idPrefix}-condition-notes`}
          type="text"
          maxLength={1000}
          value={item.conditionNotes}
          onChange={(e) => onChange({ conditionNotes: e.target.value })}
          className={fieldClass}
        />
      </div>
    </div>
  );
};

export default ProcurementReceivedFields;
