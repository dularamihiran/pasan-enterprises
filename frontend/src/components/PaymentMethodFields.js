import { PAYMENT_METHODS } from '../constants/payments';

const fieldClass = 'w-full px-3 py-2 border border-slate-300 rounded-lg bg-white/50';

// Payment method select, plus the cheque number when it is needed.
// value: { paymentMethod, chequeNumber }
const PaymentMethodFields = ({ idPrefix, value, onChange }) => (
  <>
    <div>
      <label htmlFor={`${idPrefix}-method`} className="block text-sm font-medium text-slate-700 mb-2">Payment Method</label>
      <select
        id={`${idPrefix}-method`}
        value={value.paymentMethod}
        onChange={(e) => onChange({ ...value, paymentMethod: e.target.value })}
        className={fieldClass}
      >
        {PAYMENT_METHODS.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
      </select>
    </div>
    {value.paymentMethod === 'cheque' && (
      <div>
        <label htmlFor={`${idPrefix}-cheque`} className="block text-sm font-medium text-slate-700 mb-2">Cheque Number *</label>
        <input
          id={`${idPrefix}-cheque`}
          type="text"
          value={value.chequeNumber}
          onChange={(e) => onChange({ ...value, chequeNumber: e.target.value })}
          className={fieldClass}
        />
      </div>
    )}
  </>
);

export default PaymentMethodFields;
