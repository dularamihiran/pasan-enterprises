import { useState, useEffect } from 'react';
import {
  ArrowLeftIcon,
  CheckIcon,
  ExclamationTriangleIcon,
  PlusIcon,
  TrashIcon
} from '@heroicons/react/24/outline';
import ProcurementReceivedFields from './ProcurementReceivedFields';
import { cardClass } from './SalesDocumentForm';
import {
  CURRENCIES,
  PAYMENT_STATUSES,
  PROCUREMENT_STATUSES,
  SHIPPING_METHODS,
  applyStatusToItems,
  canHaveReceived,
  formatMoney,
  getReceivedError,
  isEntered
} from '../constants/procurements';
import { procurementAPI, handleApiError } from '../services/apiService';
import { dateInputToISO, toDateInputValue } from '../utils/delivery';
import { formatCurrency, toNumber } from '../utils/documentTotals';

const labelClass = 'block text-sm font-medium text-slate-700 mb-1';
const fieldClass = 'w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-violet-500 bg-white/50';
const linkButtonClass = 'mt-1 text-sm text-violet-700 hover:text-violet-900';

const SUPPLIER_FIELDS = [
  ['contactPerson', 'Contact Person'],
  ['phone', 'Phone / WeChat'],
  ['email', 'Email'],
  ['address', 'Address']
];

// `key` identifies the row on the page only
let nextItemKey = 1;
const toFormItem = (item = {}) => ({
  key: nextItemKey++,
  name: item.name || '',
  details: item.details || '',
  unitPrice: item.unitPrice ?? '',
  orderedQuantity: item.orderedQuantity ?? 1,
  receivedQuantity: item.receivedQuantity ?? '',
  condition: item.condition || '',
  conditionNotes: item.conditionNotes || ''
});

const toFormValues = (procurement) => ({
  orderDate: procurement ? toDateInputValue(procurement.orderDate) : toDateInputValue(new Date()),
  status: procurement?.status || 'ordered',
  supplierReference: procurement?.supplierReference || '',
  salesOrderId: procurement?.salesOrderId || '',
  currency: procurement?.currency || 'USD',
  orderAmount: procurement?.orderAmount ?? '',
  exchangeRate: procurement?.exchangeRate ?? '',
  paymentStatus: procurement?.paymentStatus || 'unpaid',
  paidAmount: procurement?.paidAmount ?? '',
  notes: procurement?.notes || '',
  supplier: {
    name: '', contactPerson: '', phone: '', email: '', address: '', ...procurement?.supplier
  },
  shipping: {
    method: procurement?.shipping?.method || '',
    company: procurement?.shipping?.company || '',
    trackingNumber: procurement?.shipping?.trackingNumber || '',
    dispatchDate: toDateInputValue(procurement?.shipping?.dispatchDate),
    expectedArrivalDate: toDateInputValue(procurement?.shipping?.expectedArrivalDate),
    arrivalDate: toDateInputValue(procurement?.shipping?.arrivalDate)
  },
  items: procurement ? procurement.items.map(toFormItem) : [toFormItem()]
});

const Field = ({ id, label, className = '', children }) => (
  <div className={className}>
    <label htmlFor={id} className={labelClass}>{label}</label>
    {children}
  </div>
);

const Options = ({ options }) =>
  options.map(({ value, label }) => <option key={value} value={value}>{label}</option>);

// Adds a purchase order, or edits `procurement`. Only the machine names and
// ordered counts are required. Calls onSaved(procurement) after saving.
const ProcurementForm = ({ procurement, onBack, onSaved }) => {
  const [form, setForm] = useState(() => toFormValues(procurement));
  const [isChanged, setIsChanged] = useState(false);
  const [options, setOptions] = useState({ salesOrders: [], suppliers: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    procurementAPI.getFormOptions()
      .then((response) => {
        if (!cancelled) setOptions(response.data.data);
      })
      .catch((err) => {
        if (!cancelled) setError(`Failed to load the sales orders: ${err.userMessage || handleApiError(err).message}`);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = (changes) => {
    setIsChanged(true);
    setForm((prev) => ({ ...prev, ...changes }));
  };
  const updateSupplier = (changes) => update({ supplier: { ...form.supplier, ...changes } });
  const updateShipping = (changes) => update({ shipping: { ...form.shipping, ...changes } });
  const updateItem = (key, changes) =>
    update({ items: form.items.map((item) => (item.key === key ? { ...item, ...changes } : item)) });

  // Choosing a supplier that was used before fills in the details that are still empty
  const changeSupplierName = (name) => {
    const known = options.suppliers.find((supplier) => supplier.name === name);
    const details = known
      ? Object.fromEntries(SUPPLIER_FIELDS.map(([field]) => [field, form.supplier[field] || known[field] || '']))
      : {};
    updateSupplier({ name, ...details });
  };

  // A linked sales order that is invoiced by now is not in the list any more
  const salesOrder = options.salesOrders.find(({ _id }) => _id === form.salesOrderId);
  const showSavedSalesOrder = procurement?.salesOrderId &&
    !options.salesOrders.some(({ _id }) => _id === procurement.salesOrderId);

  const addSalesOrderMachines = () => {
    const current = form.items.filter((item) => item.name.trim());
    const names = new Set(current.map((item) => item.name.trim().toLowerCase()));
    const added = salesOrder.items
      .filter(({ name }) => !names.has(name.trim().toLowerCase()))
      .map(({ name, quantity }) => toFormItem({ name, orderedQuantity: quantity }));
    update({ items: applyStatusToItems([...current, ...added], form.status) });
  };

  const showReceived = canHaveReceived(form.status);
  const clearsReceived = procurement && canHaveReceived(procurement.status) && !showReceived;
  const itemsTotal = Math.round(
    form.items.reduce((sum, item) => sum + toNumber(item.unitPrice) * toNumber(item.orderedQuantity), 0) * 100
  ) / 100;

  const validate = () => {
    for (const [index, item] of form.items.entries()) {
      if (!item.name.trim()) return `Enter the name of machine ${index + 1}, or remove it`;
      const ordered = Number(item.orderedQuantity);
      if (!Number.isInteger(ordered) || ordered < 1) return `${item.name}: the ordered count must be a whole number, 1 or more`;
      if (toNumber(item.unitPrice) < 0) return `${item.name}: the unit price cannot be negative`;
      const receivedError = showReceived && getReceivedError(item);
      if (receivedError) return receivedError;
    }
    if ([form.orderAmount, form.exchangeRate, form.paidAmount].some((value) => toNumber(value) < 0)) {
      return 'Amounts cannot be negative';
    }
    if (form.paymentStatus === 'partial' && isEntered(form.orderAmount) && toNumber(form.paidAmount) > toNumber(form.orderAmount)) {
      return 'The paid amount cannot be more than the order amount';
    }
    return '';
  };

  const showError = (message) => {
    setError(message);
    document.getElementById('procurement-form')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSave = async () => {
    const validationError = validate();
    if (validationError) {
      showError(validationError);
      return;
    }

    const data = {
      ...form,
      orderDate: dateInputToISO(form.orderDate),
      shipping: {
        ...form.shipping,
        dispatchDate: dateInputToISO(form.shipping.dispatchDate),
        expectedArrivalDate: dateInputToISO(form.shipping.expectedArrivalDate),
        arrivalDate: dateInputToISO(form.shipping.arrivalDate)
      },
      items: form.items.map(({ key, isAutoFilled, ...item }) => item)
    };

    try {
      setSaving(true);
      setError('');
      const response = procurement
        ? await procurementAPI.update(procurement._id, { ...data, version: procurement.__v })
        : await procurementAPI.create(data);
      onSaved(response.data.data);
    } catch (err) {
      showError(`Failed to save the purchase order: ${err.userMessage || handleApiError(err).message}`);
      setSaving(false);
    }
  };

  const handleBack = () => {
    if (!isChanged || window.confirm('Leave without saving? The details you entered will be lost.')) onBack();
  };

  return (
    <div id="procurement-form" className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-violet-800 to-violet-600 bg-clip-text text-transparent">
            {procurement ? `Edit Purchase Order ${procurement.procurementNumber}` : 'New Purchase Order'}
          </h1>
          <p className="text-slate-600 mt-2 text-sm sm:text-base">
            Only the machine names and ordered counts are required. You can fill in the rest later.
          </p>
        </div>
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center justify-center px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 font-medium"
        >
          <ArrowLeftIcon className="w-5 h-5 mr-2" />
          Back to Procurements
        </button>
      </div>

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-lg flex items-center">
          <ExclamationTriangleIcon className="w-5 h-5 mr-2 flex-shrink-0" />
          <span className="text-sm sm:text-base break-words min-w-0">{error}</span>
        </div>
      )}

      <div className={cardClass}>
        <h3 className="text-lg font-bold text-slate-800 mb-4">Order</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Field id="procurement-order-date" label="Order Date">
            <input id="procurement-order-date" type="date" value={form.orderDate} onChange={(e) => update({ orderDate: e.target.value })} className={fieldClass} />
          </Field>
          <Field id="procurement-status" label="Status">
            <select
              id="procurement-status"
              value={form.status}
              onChange={(e) => update({ status: e.target.value, items: applyStatusToItems(form.items, e.target.value) })}
              className={fieldClass}
            >
              <Options options={PROCUREMENT_STATUSES} />
            </select>
          </Field>
          <Field id="procurement-reference" label="Supplier Invoice No">
            <input id="procurement-reference" type="text" maxLength={200} value={form.supplierReference} onChange={(e) => update({ supplierReference: e.target.value })} className={fieldClass} />
          </Field>
          <Field id="procurement-sales-order" label="For Sales Order">
            <select id="procurement-sales-order" value={form.salesOrderId} onChange={(e) => update({ salesOrderId: e.target.value })} className={fieldClass}>
              <option value="">None</option>
              {showSavedSalesOrder && (
                <option value={procurement.salesOrderId}>{procurement.salesOrderNumber} - {procurement.customerName}</option>
              )}
              {options.salesOrders.map(({ _id, salesOrderNumber, customerName }) => (
                <option key={_id} value={_id}>{salesOrderNumber} - {customerName}</option>
              ))}
            </select>
            {salesOrder && (
              <button type="button" onClick={addSalesOrderMachines} className={linkButtonClass}>
                Add the machines from this sales order
              </button>
            )}
          </Field>
        </div>
        {clearsReceived && (
          <p className="mt-4 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            With this status, the received counts, conditions and arrival date will be cleared when you save.
          </p>
        )}
      </div>

      <div className={cardClass}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold text-slate-800">Machines ({form.items.length})</h3>
          <button
            type="button"
            onClick={() => update({ items: applyStatusToItems([...form.items, toFormItem()], form.status) })}
            className="text-sm bg-violet-500 text-white px-3 py-2 rounded-lg hover:bg-violet-600 flex items-center"
          >
            <PlusIcon className="w-4 h-4 mr-1" />
            Add Machine
          </button>
        </div>
        <div className="space-y-4">
          {form.items.map((item, index) => {
            const id = `procurement-item-${item.key}`;
            return (
              <div key={item.key} className="border border-slate-200 rounded-lg p-4 bg-white/50 space-y-3">
                <div className="grid grid-cols-2 lg:grid-cols-12 gap-3">
                  <Field id={`${id}-name`} label="Machine Name *" className="col-span-2 lg:col-span-4">
                    <input id={`${id}-name`} type="text" maxLength={200} value={item.name} onChange={(e) => updateItem(item.key, { name: e.target.value })} className={fieldClass} />
                  </Field>
                  <Field id={`${id}-details`} label="Model / Details" className="col-span-2 lg:col-span-3">
                    <textarea id={`${id}-details`} rows="1" maxLength={2000} value={item.details} onChange={(e) => updateItem(item.key, { details: e.target.value })} className={fieldClass} />
                  </Field>
                  <Field id={`${id}-ordered`} label="Ordered Count *" className="lg:col-span-2">
                    <input
                      id={`${id}-ordered`}
                      type="number"
                      min="1"
                      step="1"
                      value={item.orderedQuantity}
                      onChange={(e) => updateItem(item.key, {
                        orderedQuantity: e.target.value,
                        ...(item.isAutoFilled && { receivedQuantity: e.target.value })
                      })}
                      className={fieldClass}
                    />
                  </Field>
                  <Field id={`${id}-price`} label={`Unit Price (${form.currency})`} className="lg:col-span-2">
                    <input id={`${id}-price`} type="number" min="0" step="0.01" value={item.unitPrice} onChange={(e) => updateItem(item.key, { unitPrice: e.target.value })} className={fieldClass} />
                  </Field>
                  <div className="col-span-2 lg:col-span-1 flex items-end justify-end">
                    <button
                      type="button"
                      onClick={() => update({ items: form.items.filter(({ key }) => key !== item.key) })}
                      disabled={form.items.length === 1}
                      aria-label={`Remove machine ${index + 1}`}
                      className="p-2 text-red-500 hover:text-red-700 disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <TrashIcon className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                {showReceived && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <ProcurementReceivedFields idPrefix={id} item={item} onChange={(changes) => updateItem(item.key, changes)} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className={cardClass}>
          <h3 className="text-lg font-bold text-slate-800 mb-4">Supplier</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field id="procurement-supplier-name" label="Supplier Name" className="sm:col-span-2">
              <input
                id="procurement-supplier-name"
                type="text"
                list="procurement-suppliers"
                autoComplete="off"
                maxLength={200}
                value={form.supplier.name}
                onChange={(e) => changeSupplierName(e.target.value)}
                className={fieldClass}
              />
              <datalist id="procurement-suppliers">
                {options.suppliers.map(({ name }) => <option key={name} value={name} />)}
              </datalist>
            </Field>
            {SUPPLIER_FIELDS.map(([field, label]) => (
              <Field key={field} id={`procurement-supplier-${field}`} label={label}>
                <input
                  id={`procurement-supplier-${field}`}
                  type="text"
                  maxLength={field === 'address' ? 500 : 200}
                  value={form.supplier[field]}
                  onChange={(e) => updateSupplier({ [field]: e.target.value })}
                  className={fieldClass}
                />
              </Field>
            ))}
          </div>
        </div>

        <div className={cardClass}>
          <h3 className="text-lg font-bold text-slate-800 mb-4">Payment</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field id="procurement-currency" label="Currency">
              <select id="procurement-currency" value={form.currency} onChange={(e) => update({ currency: e.target.value })} className={fieldClass}>
                <Options options={CURRENCIES} />
              </select>
            </Field>
            <Field id="procurement-amount" label={`Order Amount (${form.currency})`}>
              <input id="procurement-amount" type="number" min="0" step="0.01" value={form.orderAmount} onChange={(e) => update({ orderAmount: e.target.value })} className={fieldClass} />
              {itemsTotal > 0 && itemsTotal !== toNumber(form.orderAmount) && (
                <button type="button" onClick={() => update({ orderAmount: itemsTotal })} className={linkButtonClass}>
                  Use machines total: {formatMoney(itemsTotal, form.currency)}
                </button>
              )}
            </Field>
            {form.currency !== 'LKR' && (
              <Field id="procurement-rate" label={`Exchange Rate (Rs. per 1 ${form.currency})`}>
                <input id="procurement-rate" type="number" min="0" step="0.0001" value={form.exchangeRate} onChange={(e) => update({ exchangeRate: e.target.value })} className={fieldClass} />
                {toNumber(form.orderAmount) > 0 && toNumber(form.exchangeRate) > 0 && (
                  <p className="mt-1 text-sm text-slate-600">= {formatCurrency(toNumber(form.orderAmount) * toNumber(form.exchangeRate))}</p>
                )}
              </Field>
            )}
            <Field id="procurement-payment-status" label="Payment Status">
              <select id="procurement-payment-status" value={form.paymentStatus} onChange={(e) => update({ paymentStatus: e.target.value })} className={fieldClass}>
                <Options options={PAYMENT_STATUSES} />
              </select>
            </Field>
            {form.paymentStatus === 'partial' && (
              <Field id="procurement-paid" label={`Paid Amount (${form.currency})`}>
                <input id="procurement-paid" type="number" min="0" step="0.01" value={form.paidAmount} onChange={(e) => update({ paidAmount: e.target.value })} className={fieldClass} />
              </Field>
            )}
          </div>
        </div>
      </div>

      <div className={cardClass}>
        <h3 className="text-lg font-bold text-slate-800 mb-4">Shipping</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Field id="procurement-method" label="Shipping Method">
            <select id="procurement-method" value={form.shipping.method} onChange={(e) => updateShipping({ method: e.target.value })} className={fieldClass}>
              <option value="">Not selected</option>
              <Options options={SHIPPING_METHODS} />
            </select>
          </Field>
          <Field id="procurement-company" label="Shipping Company">
            <input id="procurement-company" type="text" maxLength={200} value={form.shipping.company} onChange={(e) => updateShipping({ company: e.target.value })} className={fieldClass} />
          </Field>
          <Field id="procurement-tracking" label="Tracking / Container / BL Number">
            <input id="procurement-tracking" type="text" maxLength={200} value={form.shipping.trackingNumber} onChange={(e) => updateShipping({ trackingNumber: e.target.value })} className={fieldClass} />
          </Field>
          <Field id="procurement-dispatch-date" label="Dispatch Date">
            <input id="procurement-dispatch-date" type="date" value={form.shipping.dispatchDate} onChange={(e) => updateShipping({ dispatchDate: e.target.value })} className={fieldClass} />
          </Field>
          <Field id="procurement-expected-date" label="Expected Arrival Date">
            <input id="procurement-expected-date" type="date" value={form.shipping.expectedArrivalDate} onChange={(e) => updateShipping({ expectedArrivalDate: e.target.value })} className={fieldClass} />
          </Field>
          {showReceived && (
            <Field id="procurement-arrival-date" label="Arrival Date">
              <input id="procurement-arrival-date" type="date" value={form.shipping.arrivalDate} onChange={(e) => updateShipping({ arrivalDate: e.target.value })} className={fieldClass} />
            </Field>
          )}
        </div>
      </div>

      <div className={cardClass}>
        <label htmlFor="procurement-notes" className="block text-lg font-bold text-slate-800 mb-3">Notes</label>
        <textarea id="procurement-notes" rows="3" maxLength={5000} value={form.notes} onChange={(e) => update({ notes: e.target.value })} className={fieldClass} />
      </div>

      <div className="flex justify-center">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-8 py-4 bg-gradient-to-r from-violet-500 to-violet-600 text-white rounded-xl font-bold text-lg hover:scale-105 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center shadow-lg"
        >
          <CheckIcon className="w-6 h-6 mr-2" />
          {saving ? 'Saving...' : procurement ? 'Save Changes' : 'Save Purchase Order'}
        </button>
      </div>
    </div>
  );
};

export default ProcurementForm;
