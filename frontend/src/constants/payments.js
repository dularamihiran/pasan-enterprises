export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' }
];

// e.g. "Cheque (No. 123456)"
export const formatPaymentMethod = (method, chequeNumber) => {
  const label = PAYMENT_METHODS.find((option) => option.value === method)?.label || '-';
  return method === 'cheque' && chequeNumber ? `${label} (No. ${chequeNumber})` : label;
};
