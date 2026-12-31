import { useState, useEffect, useCallback } from 'react';
import {
  ArrowDownTrayIcon,
  CalendarDaysIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CurrencyDollarIcon,
  DocumentCheckIcon,
  ExclamationTriangleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  UserCircleIcon,
  UserIcon
} from '@heroicons/react/24/outline';
import ProformaInvoiceForm from '../components/ProformaInvoiceForm';
import { proformaInvoiceAPI, handleApiError } from '../services/apiService';
import { downloadProformaInvoicePDF } from '../services/proformaInvoiceService';
import { formatCurrency } from '../utils/documentTotals';

const ITEMS_PER_PAGE = 10;

const formatDateTime = (date) =>
  new Date(date).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });

const Detail = ({ label, value }) =>
  value ? <p><span className="font-medium text-slate-700">{label}:</span> {value}</p> : null;

const ProformaDetails = ({ proforma }) => {
  const { customerInfo, items, extras } = proforma;
  const terms = proforma.termsAndConditions.split('\n').map((term) => term.trim()).filter(Boolean);

  return (
    <div className="mt-4 pt-4 border-t border-slate-200 space-y-4 text-sm text-slate-600">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-slate-50 rounded-lg p-4 space-y-1">
          <h4 className="font-medium text-slate-900 mb-2">Customer Information</h4>
          <Detail label="Name" value={customerInfo.name} />
          <Detail label="Phone" value={customerInfo.phone} />
          <Detail label="Email" value={customerInfo.email} />
          <Detail label="NIC" value={customerInfo.nic} />
          <Detail label="VAT No" value={customerInfo.vatNo} />
          <Detail label="Address" value={customerInfo.address} />
        </div>
        <div className="bg-slate-50 rounded-lg p-4 space-y-1">
          <h4 className="font-medium text-slate-900 mb-2">Summary</h4>
          <div className="flex justify-between"><span>Subtotal (excl. VAT):</span><span>{formatCurrency(proforma.subtotal)}</span></div>
          <div className="flex justify-between"><span>VAT:</span><span>{formatCurrency(proforma.vatAmount)}</span></div>
          {proforma.discountAmount > 0 && (
            <div className="flex justify-between"><span>Discount:</span><span>-{formatCurrency(proforma.discountAmount)}</span></div>
          )}
          {extras.map((extra, index) => (
            <div key={index} className="flex justify-between gap-4"><span>{extra.description}:</span><span>{formatCurrency(extra.amount)}</span></div>
          ))}
          <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1">
            <span>Final Total:</span><span className="text-green-600">{formatCurrency(proforma.finalTotal)}</span>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2">Machine</th>
              <th className="px-4 py-2 text-right">Qty</th>
              <th className="px-4 py-2 text-right">Unit Price</th>
              <th className="px-4 py-2 text-right">VAT</th>
              <th className="px-4 py-2 text-right">Warranty</th>
              <th className="px-4 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {items.map((item) => (
              <tr key={item.machineId} className="align-top">
                <td className="px-4 py-3 min-w-[200px]">
                  <p className="font-medium text-slate-900">{item.name}</p>
                  <p className="text-xs">ID: {item.itemId}</p>
                  {item.serialNumbers.length > 0 && (
                    <p className="text-xs font-mono mt-1">S/N: {item.serialNumbers.join(', ')}</p>
                  )}
                  {item.description && <p className="text-xs mt-1 whitespace-pre-line">{item.description}</p>}
                </td>
                <td className="px-4 py-3 text-right">{item.quantity}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">{formatCurrency(item.unitPrice)}</td>
                <td className="px-4 py-3 text-right">{item.vatPercentage}%</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">{item.warrantyMonths} months</td>
                <td className="px-4 py-3 text-right whitespace-nowrap font-medium text-slate-900">{formatCurrency(item.totalPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-slate-50 rounded-lg p-4">
        <h4 className="font-medium text-slate-900 mb-2">Terms & Conditions</h4>
        <ol className="list-decimal pl-5 space-y-1">
          {terms.map((term, index) => <li key={index}>{term}</li>)}
        </ol>
      </div>
    </div>
  );
};

const ProformaInvoices = () => {
  const [showForm, setShowForm] = useState(false);
  const [proformas, setProformas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState({ search: '', page: 1 });
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [expandedId, setExpandedId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);

  // Debounce the search box
  useEffect(() => {
    const timer = setTimeout(() => {
      const search = searchInput.trim();
      setQuery((prev) => (prev.search === search ? prev : { search, page: 1 }));
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadProformas = useCallback(async () => {
    try {
      setLoading(true);
      const params = { page: query.page, limit: ITEMS_PER_PAGE };
      if (query.search) params.search = query.search;
      const response = await proformaInvoiceAPI.getAll(params);
      setProformas(response.data.data);
      setTotalPages(response.data.pages);
      setTotal(response.data.total);
    } catch (err) {
      setError(err.userMessage || handleApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    loadProformas();
  }, [loadProformas]);

  // PDFs are not stored: they are generated from the saved details every time
  const handleDownload = async (proforma) => {
    setDownloadingId(proforma._id);
    setError('');
    const result = await downloadProformaInvoicePDF(proforma);
    if (!result.success) setError(result.message);
    setDownloadingId(null);
  };

  const handleCreated = async (proforma) => {
    const result = await downloadProformaInvoicePDF(proforma);
    setShowForm(false);
    if (result.success) {
      setError('');
      setSuccessMessage(`Proforma invoice ${proforma.proformaNumber} saved and downloaded`);
    } else {
      setSuccessMessage('');
      setError(`Proforma invoice ${proforma.proformaNumber} was saved, but the PDF failed to generate. Use its PDF button to try again.`);
    }
    // Show the new proforma invoice at the top of the list
    setSearchInput('');
    setQuery({ search: '', page: 1 });
  };

  if (showForm) {
    return <ProformaInvoiceForm onBack={() => setShowForm(false)} onCreated={handleCreated} />;
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6 sm:mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-violet-800 to-violet-600 bg-clip-text text-transparent">
            Proforma Invoices
          </h1>
          <p className="text-slate-600 mt-2 text-sm sm:text-base">View, download and create proforma invoices</p>
        </div>
        <button
          onClick={() => {
            setError('');
            setSuccessMessage('');
            setShowForm(true);
          }}
          className="inline-flex items-center justify-center px-4 py-2 bg-gradient-to-r from-violet-500 to-violet-600 text-white rounded-xl hover:scale-105 transition-all duration-200 font-medium shadow-lg"
        >
          <PlusIcon className="w-5 h-5 mr-2" />
          Add Proforma Invoice
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-4 bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-lg flex items-center">
          <ExclamationTriangleIcon className="w-5 h-5 mr-2 flex-shrink-0" />
          <span className="text-sm sm:text-base">{error}</span>
        </div>
      )}
      {successMessage && (
        <div role="status" className="mb-4 bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-lg flex items-center">
          <CheckCircleIcon className="w-5 h-5 mr-2 flex-shrink-0" />
          <span className="text-sm sm:text-base">{successMessage}</span>
        </div>
      )}

      <div className="relative mb-6">
        <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-slate-400" />
        <input
          type="text"
          aria-label="Search proforma invoices"
          placeholder="Search by proforma number, customer, phone, machine, serial number or created by..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="w-full pl-10 pr-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:border-violet-500 bg-white/60"
        />
      </div>

      <div className="bg-white/60 backdrop-blur-sm rounded-2xl shadow-xl border border-slate-200/50 overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-semibold text-slate-800">All Proforma Invoices</h2>
          <span className="text-sm text-slate-600">{total} found</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-violet-600"></div>
            <span className="ml-3 text-slate-600">Loading proforma invoices...</span>
          </div>
        ) : proformas.length === 0 ? (
          <div className="text-center py-12">
            <DocumentCheckIcon className="w-12 h-12 text-slate-400 mx-auto mb-4" />
            <p className="text-slate-600">
              {query.search ? 'No proforma invoices match your search' : 'No proforma invoices yet'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {proformas.map((proforma) => {
              const isExpanded = expandedId === proforma._id;
              return (
                <div key={proforma._id} className="p-4 sm:p-6">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-semibold text-slate-900">{proforma.proformaNumber}</h3>
                      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
                        <span className="flex items-center"><UserIcon className="w-4 h-4 mr-2 text-slate-400" />{proforma.customerInfo.name} • {proforma.customerInfo.phone}</span>
                        <span className="flex items-center"><CalendarDaysIcon className="w-4 h-4 mr-2 text-slate-400" />{formatDateTime(proforma.createdAt)}</span>
                        <span className="flex items-center font-medium text-slate-900"><CurrencyDollarIcon className="w-4 h-4 mr-2 text-slate-400" />{formatCurrency(proforma.finalTotal)}</span>
                        <span className="flex items-center"><UserCircleIcon className="w-4 h-4 mr-2 text-slate-400" />Created by {proforma.createdBy.fullName}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={() => handleDownload(proforma)}
                        disabled={downloadingId === proforma._id}
                        className="inline-flex items-center px-3 py-2 text-sm font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 disabled:opacity-50"
                      >
                        <ArrowDownTrayIcon className="w-4 h-4 mr-2" />
                        {downloadingId === proforma._id ? 'Generating...' : 'PDF'}
                      </button>
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : proforma._id)}
                        aria-expanded={isExpanded}
                        className="inline-flex items-center px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        {isExpanded ? <ChevronUpIcon className="w-4 h-4 mr-2" /> : <ChevronDownIcon className="w-4 h-4 mr-2" />}
                        {isExpanded ? 'Hide' : 'Details'}
                      </button>
                    </div>
                  </div>
                  {isExpanded && <ProformaDetails proforma={proforma} />}
                </div>
              );
            })}
          </div>
        )}

        {!loading && totalPages > 1 && (
          <div className="px-4 sm:px-6 py-4 border-t border-slate-200 flex items-center justify-center space-x-3">
            <button
              onClick={() => setQuery({ ...query, page: query.page - 1 })}
              disabled={query.page <= 1}
              className="px-3 py-1 text-sm border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Previous
            </button>
            <span className="text-sm text-slate-600">Page {query.page} of {totalPages}</span>
            <button
              onClick={() => setQuery({ ...query, page: query.page + 1 })}
              disabled={query.page >= totalPages}
              className="px-3 py-1 text-sm border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ProformaInvoices;
