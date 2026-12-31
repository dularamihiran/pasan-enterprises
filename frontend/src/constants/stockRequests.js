export const STOCK_REQUEST_STATUSES = [
  { value: 'pending', label: 'Pending', className: 'bg-amber-100 text-amber-800' },
  { value: 'approved', label: 'Approved', className: 'bg-green-100 text-green-700' },
  { value: 'ordered', label: 'Ordered', className: 'bg-blue-100 text-blue-700' },
  { value: 'rejected', label: 'Rejected', className: 'bg-red-100 text-red-700' }
];

export const PRIORITIES = [
  { value: 'low', label: 'Low', className: 'bg-slate-100 text-slate-600' },
  { value: 'medium', label: 'Medium', className: 'bg-sky-100 text-sky-700' },
  { value: 'high', label: 'High', className: 'bg-orange-100 text-orange-700' },
  { value: 'urgent', label: 'Urgent', className: 'bg-red-600 text-white' }
];

export const getStatus = (value) => STOCK_REQUEST_STATUSES.find((status) => status.value === value);
export const getPriority = (value) => PRIORITIES.find((priority) => priority.value === value);
