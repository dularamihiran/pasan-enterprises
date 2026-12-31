import { toNumber } from '../utils/documentTotals';

export const PROCUREMENT_STATUSES = [
  { value: 'ordered', label: 'Ordered', className: 'bg-blue-100 text-blue-700' },
  { value: 'shipped', label: 'Shipped', className: 'bg-violet-100 text-violet-700' },
  { value: 'partially_received', label: 'Partially Received', className: 'bg-orange-100 text-orange-700' },
  { value: 'received', label: 'Received', className: 'bg-green-100 text-green-700' },
  { value: 'cancelled', label: 'Cancelled', className: 'bg-slate-200 text-slate-700' }
];

export const PAYMENT_STATUSES = [
  { value: 'unpaid', label: 'Not Paid', className: 'bg-red-100 text-red-700' },
  { value: 'partial', label: 'Partially Paid', className: 'bg-orange-100 text-orange-700' },
  { value: 'paid', label: 'Fully Paid', className: 'bg-green-100 text-green-700' }
];

export const SHIPPING_METHODS = [
  { value: 'sea', label: 'Sea Freight' },
  { value: 'air', label: 'Air Freight' },
  { value: 'courier', label: 'Courier' },
  { value: 'other', label: 'Other' }
];

export const ITEM_CONDITIONS = [
  { value: 'good', label: 'Good' },
  { value: 'partly_damaged', label: 'Some Units Damaged' },
  { value: 'damaged', label: 'Damaged' },
  { value: 'parts_missing', label: 'Parts Missing' },
  { value: 'wrong_item', label: 'Wrong Item' }
];

export const CURRENCIES = [
  { value: 'USD', label: 'USD - US Dollar' },
  { value: 'CNY', label: 'CNY - Chinese Yuan' },
  { value: 'EUR', label: 'EUR - Euro' },
  { value: 'LKR', label: 'LKR - Sri Lankan Rupee' }
];

export const getOption = (options, value) => options.find((option) => option.value === value);

// Received counts, conditions and the arrival date only apply once goods can have arrived
export const canHaveReceived = (status) => !['ordered', 'shipped'].includes(status);

export const isEntered = (value) => value !== undefined && value !== null && value !== '';

// Shown when the received count is not what was ordered, e.g. "2 short"
export const getCountDifference = ({ orderedQuantity, receivedQuantity }) => {
  if (!isEntered(receivedQuantity)) return '';
  const difference = toNumber(receivedQuantity) - toNumber(orderedQuantity);
  if (difference === 0) return '';
  return difference < 0 ? `${-difference} short` : `${difference} extra`;
};

// Form items after the status is changed: "Received" fills in the ordered count
// where no received count is entered, other statuses take that back out
export const applyStatusToItems = (items, status) =>
  items.map((item) => {
    if (status === 'received' && !isEntered(item.receivedQuantity)) {
      return { ...item, receivedQuantity: item.orderedQuantity, isAutoFilled: true };
    }
    return status !== 'received' && item.isAutoFilled
      ? { ...item, receivedQuantity: '', isAutoFilled: false }
      : item;
  });

// Error message for the received count of a form item, or ''
export const getReceivedError = ({ name, receivedQuantity }) =>
  isEntered(receivedQuantity) && !(Number.isInteger(Number(receivedQuantity)) && Number(receivedQuantity) >= 0)
    ? `${name}: the received count must be a whole number`
    : '';

export const formatMoney = (amount, currency) =>
  `${currency} ${toNumber(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const formatDate = (date) =>
  new Date(date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
