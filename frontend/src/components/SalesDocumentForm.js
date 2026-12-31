import { useState, useEffect } from 'react';
import {
  ArrowLeftIcon,
  CheckIcon,
  DocumentArrowDownIcon,
  ExclamationTriangleIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon
} from '@heroicons/react/24/outline';
import { machineAPI, customerAPI, handleApiError } from '../services/apiService';
import { getLineAmounts, getDocumentTotals, formatCurrency, toNumber } from '../utils/documentTotals';
import { formatStock, getMachineStock, loadDocumentItems } from '../utils/salesDocumentItems';

const MACHINES_PER_PAGE = 5;
const EMPTY_CUSTOMER = { name: '', phone: '', email: '', nic: '', address: '', vatNo: '' };

export const cardClass = 'bg-white/60 backdrop-blur-sm rounded-2xl shadow-xl border border-slate-200/50 p-4 sm:p-6';
export const inputClass = 'w-full px-4 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-violet-500 bg-white/50';
const smallInputClass = 'w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-violet-500';
const smallLabelClass = 'block text-xs font-medium text-slate-700 mb-1';

const SummaryRow = ({ label, value, className = 'text-slate-600' }) => (
  <div className={`flex justify-between text-sm ${className}`}>
    <span>{label}</span>
    <span>{value}</span>
  </div>
);

// Form shared by proforma invoices and sales orders: machines, extra
// charges, discount and customer. The sections that only one of them has are
// rendered by `children(totals)` below the customer section.
//  - documentName:     e.g. "proforma invoice", used in messages
//  - sourceDocument:   saved document to auto-fill the form from (optional)
//  - isEditing:        sourceDocument is a sales order that is being edited
//  - validateSections: (totals) => error message for the extra sections, or ''
//  - onSave:           (details, totals) => Promise, rejects if saving failed
const SalesDocumentForm = ({
  title,
  subtitle,
  documentName,
  backLabel,
  itemsTitle,
  defaultVatPercentage,
  sourceDocument,
  isEditing = false,
  sectionsChanged = false,
  validateSections,
  onBack,
  onSave,
  children
}) => {
  // The sales order whose reserved serial numbers can be used here
  const salesOrderId = isEditing ? sourceDocument._id : undefined;

  // Machine browser
  const [machines, setMachines] = useState([]);
  const [categories, setCategories] = useState([]);
  const [machineFilter, setMachineFilter] = useState({ search: '', category: 'all', page: 1 });
  const [machinePages, setMachinePages] = useState(1);
  const [machineTotal, setMachineTotal] = useState(0);
  const [loadingMachines, setLoadingMachines] = useState(true);

  // Customer lookup
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerResults, setCustomerResults] = useState([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);

  // The document itself. Number inputs keep the raw text while typing.
  const [items, setItems] = useState([]);
  const [extras, setExtras] = useState(() => (sourceDocument?.extras || []).map(({ description, amount }) => ({ description, amount })));
  const [discountAmount, setDiscountAmount] = useState(sourceDocument?.discountAmount || '');
  const [customerInfo, setCustomerInfo] = useState({ ...EMPTY_CUSTOMER, ...sourceDocument?.customerInfo });
  const [loadingSource, setLoadingSource] = useState(Boolean(sourceDocument));
  const [sourceWarnings, setSourceWarnings] = useState([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    machineAPI.getCategories()
      .then((response) => setCategories(response.data.data || []))
      .catch((err) => console.error('Error fetching categories:', err));
  }, []);

  // Auto-fill the machines from the source document
  useEffect(() => {
    if (!sourceDocument) return undefined;
    let cancelled = false;
    loadDocumentItems(sourceDocument.items, salesOrderId)
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setSourceWarnings(result.warnings);
      })
      .catch((err) => {
        if (!cancelled) setError(`Failed to load the machines: ${err.userMessage || handleApiError(err).message}`);
      })
      .finally(() => {
        if (!cancelled) setLoadingSource(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceDocument, salesOrderId]);

  // Load machines (debounced; ignores responses that arrive out of order)
  useEffect(() => {
    let cancelled = false;
    setLoadingMachines(true);

    const timer = setTimeout(async () => {
      try {
        const params = { page: machineFilter.page, limit: MACHINES_PER_PAGE };
        if (machineFilter.category !== 'all') params.category = machineFilter.category;
        if (machineFilter.search.trim()) params.search = machineFilter.search.trim();

        const response = await machineAPI.getAll(params);
        if (cancelled) return;
        setMachines(response.data.data || []);
        setMachinePages(response.data.pages || 1);
        setMachineTotal(response.data.total || 0);
      } catch (err) {
        if (!cancelled) setError(err.userMessage || handleApiError(err).message);
      } finally {
        if (!cancelled) setLoadingMachines(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [machineFilter]);

  // Look up existing customers while the name is being typed
  useEffect(() => {
    if (!customerQuery.trim()) {
      setCustomerResults([]);
      return undefined;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const response = await customerAPI.getAll({ search: customerQuery.trim(), limit: 10 });
        if (!cancelled) setCustomerResults(response.data.data || []);
      } catch (err) {
        console.error('Error searching customers:', err);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerQuery]);

  const selectCustomer = (customer) => {
    setCustomerInfo({
      name: customer.name || '',
      phone: customer.phone || '',
      email: customer.email || '',
      nic: customer.nic || '',
      address: customer.address || '',
      vatNo: customer.vatNo || ''
    });
    setCustomerQuery('');
    setShowCustomerDropdown(false);
  };

  const updateCustomer = (field, value) => setCustomerInfo((prev) => ({ ...prev, [field]: value }));

  const addItem = (machine) => {
    if (items.some((item) => item.machineId === machine._id)) return;
    setItems([...items, {
      machineId: machine._id,
      itemId: machine.itemId,
      name: machine.name,
      description: machine.description || '',
      quantity: 1,
      unitPrice: machine.price,
      vatPercentage: defaultVatPercentage,
      warrantyMonths: 12,
      ...getMachineStock(machine, salesOrderId),
      serialNumbers: []
    }]);
  };

  const updateItem = (machineId, changes) =>
    setItems((prev) => prev.map((item) => (item.machineId === machineId ? { ...item, ...changes } : item)));

  const removeItem = (machineId) => setItems(items.filter((item) => item.machineId !== machineId));

  // Lowering the quantity drops the serial numbers that no longer fit
  const setQuantity = (item, value) => {
    const quantity = parseInt(value, 10);
    updateItem(item.machineId, Number.isNaN(quantity)
      ? { quantity: '' }
      : { quantity: Math.max(1, quantity), serialNumbers: item.serialNumbers.slice(0, Math.max(1, quantity)) });
  };

  const toggleSerial = (item, serialNumber) => {
    if (item.serialNumbers.includes(serialNumber)) {
      updateItem(item.machineId, { serialNumbers: item.serialNumbers.filter((sn) => sn !== serialNumber) });
    } else if (item.serialNumbers.length < toNumber(item.quantity)) {
      updateItem(item.machineId, { serialNumbers: [...item.serialNumbers, serialNumber] });
    }
  };

  const updateExtra = (index, field, value) =>
    setExtras(extras.map((extra, i) => (i === index ? { ...extra, [field]: value } : extra)));

  const totals = getDocumentTotals({ items, extras, discountAmount });

  const validate = () => {
    if (items.length === 0) return 'Please add at least one machine';
    for (const item of items) {
      if (!(toNumber(item.quantity) >= 1)) return `${item.name}: enter a quantity`;
      if (item.unitPrice === '' || toNumber(item.unitPrice) < 0) return `${item.name}: enter a valid unit price`;
      if (item.vatPercentage === '' || toNumber(item.vatPercentage) < 0 || toNumber(item.vatPercentage) > 100) {
        return `${item.name}: VAT must be between 0 and 100`;
      }
    }
    const incompleteExtra = extras.find((extra) => Boolean(extra.description.trim()) !== (toNumber(extra.amount) > 0));
    if (incompleteExtra) return 'Each extra charge needs a description and an amount';
    if (!customerInfo.name.trim()) return 'Please enter the customer name';
    if (!customerInfo.phone.trim()) return 'Please enter the customer phone number';
    return validateSections(totals);
  };

  const showError = (message) => {
    setError(message);
    document.getElementById('sales-document-form')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSave = async () => {
    const validationError = validate();
    if (validationError) {
      showError(validationError);
      return;
    }

    try {
      setSaving(true);
      setError('');
      await onSave({
        customerInfo,
        items: items.map(({ availableSerialNumbers, stock, reservedCount, category, ...item }) => item),
        extras: extras.filter((extra) => extra.description.trim()),
        discountAmount: totals.discount
      }, totals);
    } catch (err) {
      showError(`Failed to save the ${documentName}: ${err.userMessage || handleApiError(err).message}`);
      setSaving(false);
    }
  };

  const handleBack = () => {
    const hasChanges = items.length > 0 || extras.length > 0 || sectionsChanged ||
      Object.values(customerInfo).some(Boolean);
    const message = isEditing
      ? 'Leave without saving? Any changes you made will be lost.'
      : `Discard this ${documentName}? The details you entered will be lost.`;
    if (!hasChanges || window.confirm(message)) {
      onBack();
    }
  };

  return (
    <div id="sales-document-form" className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6 sm:mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-violet-800 to-violet-600 bg-clip-text text-transparent">
            {title}
          </h1>
          <p className="text-slate-600 mt-2 text-sm sm:text-base">{subtitle}</p>
        </div>
        <button
          onClick={handleBack}
          className="inline-flex items-center justify-center px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 font-medium"
        >
          <ArrowLeftIcon className="w-5 h-5 mr-2" />
          {backLabel}
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-4 sm:mb-6 bg-red-50 border border-red-200 text-red-800 px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg flex items-center justify-between">
          <div className="flex items-center flex-1 min-w-0">
            <ExclamationTriangleIcon className="w-5 h-5 mr-2 flex-shrink-0" />
            <span className="text-sm sm:text-base break-words">{error}</span>
          </div>
          <button onClick={() => setError('')} aria-label="Dismiss error" className="text-red-600 hover:text-red-800 ml-2 flex-shrink-0">
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
      )}

      {sourceWarnings.length > 0 && (
        <div role="status" className="mb-4 sm:mb-6 bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 rounded-lg text-sm space-y-1">
          {sourceWarnings.map((warning) => <p key={warning}>{warning}</p>)}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 mb-6 items-start">
        {/* Machine browser */}
        <div className={cardClass}>
          <h3 className="text-lg sm:text-xl font-bold text-slate-800 mb-4">Machines</h3>
          <div className="flex flex-col md:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-slate-400" />
              <input
                type="text"
                aria-label="Search machines"
                placeholder="Search machines..."
                value={machineFilter.search}
                onChange={(e) => setMachineFilter({ ...machineFilter, search: e.target.value, page: 1 })}
                className="w-full pl-10 pr-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:border-violet-500 bg-white/50"
              />
            </div>
            <select
              aria-label="Machine category"
              value={machineFilter.category}
              onChange={(e) => setMachineFilter({ ...machineFilter, category: e.target.value, page: 1 })}
              className="px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:border-violet-500 bg-white/50 md:max-w-[45%]"
            >
              <option value="all">All Categories</option>
              {categories.map((category) => (
                <option key={category.name} value={category.name}>{category.name} ({category.count})</option>
              ))}
            </select>
          </div>

          <p className="text-sm text-slate-600 mb-4">
            {loadingMachines ? 'Loading machines...' : `Page ${machineFilter.page} of ${machinePages} (${machineTotal} machines)`}
          </p>

          <div className={`space-y-3 ${loadingMachines ? 'opacity-50' : ''}`}>
            {!loadingMachines && machines.length === 0 && (
              <p className="text-slate-600 text-center py-8">No machines found matching your criteria.</p>
            )}
            {machines.map((machine) => {
              const isAdded = items.some((item) => item.machineId === machine._id);
              return (
                <div key={machine._id} className="border border-slate-200 rounded-lg p-3 bg-white/50 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="font-semibold text-slate-800 text-sm break-words">{machine.name}</h4>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                      <span className="text-slate-500 bg-slate-100 px-2 py-1 rounded">ID: {machine.itemId}</span>
                      <span className={`px-2 py-1 rounded-full ${machine.quantity > 0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {machine.quantity > 0 ? formatStock(getMachineStock(machine, salesOrderId)) : 'Out of stock'}
                      </span>
                      <span className="font-bold text-slate-800">{formatCurrency(machine.price)}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => addItem(machine)}
                    disabled={isAdded}
                    className="px-3 py-2 bg-gradient-to-r from-violet-500 to-violet-600 text-white rounded-lg text-sm disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
                  >
                    {isAdded ? 'Added' : 'Add'}
                  </button>
                </div>
              );
            })}
          </div>

          {machinePages > 1 && (
            <div className="mt-4 flex items-center justify-center space-x-2">
              <button
                onClick={() => setMachineFilter({ ...machineFilter, page: machineFilter.page - 1 })}
                disabled={machineFilter.page <= 1}
                className="px-3 py-1 text-sm border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <button
                onClick={() => setMachineFilter({ ...machineFilter, page: machineFilter.page + 1 })}
                disabled={machineFilter.page >= machinePages}
                className="px-3 py-1 text-sm border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          )}
        </div>

        {/* Selected machines */}
        <div className={cardClass}>
          <h3 className="text-lg sm:text-xl font-bold text-slate-800 mb-4">{itemsTitle} ({items.length})</h3>
          {items.length === 0 ? (
            <p className="text-slate-500 text-center py-8">{loadingSource ? 'Loading machines...' : 'No machines added yet'}</p>
          ) : (
            <div className="space-y-4">
              {items.map((item) => {
                const amounts = getLineAmounts(item);
                const quantity = toNumber(item.quantity);
                const fieldId = (field) => `document-${field}-${item.machineId}`;
                return (
                  <div key={item.machineId} className="border border-slate-200 rounded-lg p-4 bg-white/50">
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <h5 className="font-medium text-slate-800 text-sm">{item.name}</h5>
                        <p className="text-xs text-slate-600">ID: {item.itemId} • {formatStock(item)}</p>
                      </div>
                      <button onClick={() => removeItem(item.machineId)} aria-label={`Remove ${item.name}`} className="text-red-500 hover:text-red-700">
                        <TrashIcon className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3 mb-3">
                      <div>
                        <label htmlFor={fieldId('quantity')} className={smallLabelClass}>Quantity</label>
                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => setQuantity(item, quantity - 1)}
                            aria-label="Decrease quantity"
                            className="w-7 h-7 flex-shrink-0 rounded-full bg-slate-200 flex items-center justify-center hover:bg-slate-300"
                          >
                            <MinusIcon className="w-3 h-3" />
                          </button>
                          <input
                            id={fieldId('quantity')}
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={(e) => setQuantity(item, e.target.value)}
                            className="w-16 px-2 py-1 text-xs text-center border border-slate-300 rounded focus:ring-1 focus:ring-violet-500"
                          />
                          <button
                            onClick={() => setQuantity(item, quantity + 1)}
                            aria-label="Increase quantity"
                            className="w-7 h-7 flex-shrink-0 rounded-full bg-slate-200 flex items-center justify-center hover:bg-slate-300"
                          >
                            <PlusIcon className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      {[
                        ['unitPrice', 'Unit Price (Rs., incl. VAT)', '0.01'],
                        ['vatPercentage', 'VAT %', '0.1'],
                        ['warrantyMonths', 'Warranty (months)', '1']
                      ].map(([field, label, step]) => (
                        <div key={field}>
                          <label htmlFor={fieldId(field)} className={smallLabelClass}>{label}</label>
                          <input
                            id={fieldId(field)}
                            type="number"
                            min="0"
                            step={step}
                            value={item[field]}
                            onChange={(e) => updateItem(item.machineId, { [field]: e.target.value })}
                            className={smallInputClass}
                          />
                        </div>
                      ))}
                    </div>

                    {quantity > item.stock && (
                      <p className="text-xs text-amber-700 mb-3">
                        Quantity is more than the current stock ({item.stock}). You can still save the {documentName}.
                      </p>
                    )}

                    {item.availableSerialNumbers.length > 0 && (
                      <div className="mb-3 p-2 bg-violet-50/60 border border-violet-100 rounded">
                        <div className="flex justify-between items-center mb-2 text-xs">
                          <span className="font-medium text-slate-700">Serial Numbers (Optional)</span>
                          <span className="text-slate-600">Selected {item.serialNumbers.length} / {quantity}</span>
                        </div>
                        <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                          {item.availableSerialNumbers.map((sn) => {
                            const isSelected = item.serialNumbers.includes(sn);
                            return (
                              <button
                                type="button"
                                key={sn}
                                aria-pressed={isSelected}
                                onClick={() => toggleSerial(item, sn)}
                                disabled={!isSelected && item.serialNumbers.length >= quantity}
                                className={`font-mono text-xs px-2 py-1 rounded border transition-colors disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed ${
                                  isSelected
                                    ? 'bg-violet-600 text-white border-violet-600'
                                    : 'bg-white text-slate-700 border-slate-300 hover:border-violet-400'
                                }`}
                              >
                                {sn}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="mb-3">
                      <label htmlFor={fieldId('description')} className={smallLabelClass}>Description</label>
                      <textarea
                        id={fieldId('description')}
                        rows="4"
                        value={item.description}
                        onChange={(e) => updateItem(item.machineId, { description: e.target.value })}
                        className={smallInputClass}
                      />
                    </div>

                    <div className="space-y-1 bg-slate-50 p-2 rounded text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>Base Price (excl. VAT):</span><span>{formatCurrency(amounts.base)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>VAT ({toNumber(item.vatPercentage)}%):</span><span>{formatCurrency(amounts.vat)}</span>
                      </div>
                      <div className="flex justify-between font-bold border-t border-slate-200 pt-1 text-slate-800">
                        <span>Total:</span><span>{formatCurrency(amounts.total)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 mb-6 items-start">
        {/* Extra charges and discount */}
        <div className={cardClass}>
          <div className="flex justify-between items-center mb-3">
            <h3 className="text-lg font-bold text-slate-800">Extra Charges</h3>
            <button
              onClick={() => setExtras([...extras, { description: '', amount: '' }])}
              className="text-sm bg-violet-500 text-white px-3 py-1 rounded-lg hover:bg-violet-600 flex items-center"
            >
              <PlusIcon className="w-4 h-4 mr-1" />
              Add
            </button>
          </div>
          {extras.length === 0 ? (
            <p className="text-slate-500 text-center py-3 text-sm">No extra charges</p>
          ) : (
            <div className="space-y-3">
              {extras.map((extra, index) => (
                <div key={index} className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Extra charge description"
                    placeholder="Description"
                    value={extra.description}
                    onChange={(e) => updateExtra(index, 'description', e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white/50"
                  />
                  <input
                    type="number"
                    min="0"
                    aria-label="Extra charge amount"
                    placeholder="Amount"
                    value={extra.amount}
                    onChange={(e) => updateExtra(index, 'amount', e.target.value)}
                    className="w-28 px-2 py-2 border border-slate-300 rounded-lg text-sm bg-white/50"
                  />
                  <button
                    onClick={() => setExtras(extras.filter((_, i) => i !== index))}
                    aria-label="Remove extra charge"
                    className="text-red-500 hover:text-red-700 p-2"
                  >
                    <XMarkIcon className="w-5 h-5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <label htmlFor="document-discount" className="block text-lg font-bold text-slate-800 mt-6 mb-3">Discount (Rs.)</label>
          <input
            id="document-discount"
            type="number"
            min="0"
            step="0.01"
            placeholder="0.00"
            value={discountAmount}
            onChange={(e) => setDiscountAmount(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-violet-500 focus:border-violet-500 bg-white/50 text-sm"
          />
          {items.length > 0 && toNumber(discountAmount) > totals.totalBeforeDiscount && (
            <p className="text-xs text-amber-700 mt-1">Discount is limited to {formatCurrency(totals.totalBeforeDiscount)}</p>
          )}
        </div>

        {/* Summary */}
        <div className={cardClass}>
          <h3 className="text-lg font-bold text-slate-800 mb-4">Summary</h3>
          <div className="space-y-2">
            <SummaryRow label="Subtotal (excl. VAT):" value={formatCurrency(totals.subtotal)} />
            <SummaryRow label="Total VAT:" value={formatCurrency(totals.vatAmount)} />
            {totals.discount > 0 && (
              <SummaryRow label="Discount:" value={`-${formatCurrency(totals.discount)}`} className="text-green-600" />
            )}
            {totals.extrasTotal > 0 && (
              <SummaryRow label="Extra Charges:" value={formatCurrency(totals.extrasTotal)} />
            )}
            <div className="border-t border-slate-200 pt-2 flex justify-between items-center text-xl font-bold text-slate-800">
              <span>Final Total:</span>
              <span className="text-green-600">{formatCurrency(totals.finalTotal)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Customer */}
      <div className={`${cardClass} mb-6 relative z-10`}>
        <h3 className="text-lg sm:text-xl font-bold text-slate-800 mb-4">Customer Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="relative">
            <label htmlFor="document-customer-name" className="block text-sm font-medium text-slate-700 mb-2">Customer Name *</label>
            <input
              id="document-customer-name"
              type="text"
              autoComplete="off"
              placeholder="Type to search or enter a new customer"
              value={customerInfo.name}
              onChange={(e) => {
                updateCustomer('name', e.target.value);
                setCustomerQuery(e.target.value);
                setShowCustomerDropdown(true);
              }}
              onBlur={() => setShowCustomerDropdown(false)}
              className={inputClass}
            />
            {showCustomerDropdown && customerResults.length > 0 && (
              <div className="absolute z-50 w-full mt-1 bg-white border border-slate-300 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                {customerResults.map((customer) => (
                  <div
                    key={customer._id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectCustomer(customer)}
                    className="px-4 py-3 hover:bg-slate-50 cursor-pointer border-b border-slate-100 last:border-b-0"
                  >
                    <div className="font-medium text-slate-800">{customer.name}</div>
                    <div className="text-sm text-slate-500">
                      {customer.phone}{customer.email && ` • ${customer.email}`}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          {[
            ['phone', 'Phone Number *', 'tel'],
            ['email', 'Email (Optional)', 'email'],
            ['nic', 'NIC (Optional)', 'text'],
            ['vatNo', 'Customer VAT No (Optional)', 'text'],
            ['address', 'Address (Optional)', 'text']
          ].map(([field, label, type]) => (
            <div key={field}>
              <label htmlFor={`document-customer-${field}`} className="block text-sm font-medium text-slate-700 mb-2">{label}</label>
              <input
                id={`document-customer-${field}`}
                type={type}
                value={customerInfo[field]}
                onChange={(e) => updateCustomer(field, e.target.value)}
                className={inputClass}
              />
            </div>
          ))}
        </div>
      </div>

      {children(totals)}

      <div className="flex justify-center">
        <button
          onClick={handleSave}
          disabled={items.length === 0 || saving || loadingSource}
          className="px-8 py-4 bg-gradient-to-r from-violet-500 to-violet-600 text-white rounded-xl font-bold text-lg hover:scale-105 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center shadow-lg"
        >
          {saving
            ? <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></div>
            : isEditing ? <CheckIcon className="w-6 h-6 mr-2" /> : <DocumentArrowDownIcon className="w-6 h-6 mr-2" />}
          {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Save & Download PDF'}
        </button>
      </div>
    </div>
  );
};

export default SalesDocumentForm;
