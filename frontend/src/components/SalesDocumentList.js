import { useState, useEffect } from 'react';
import {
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
import StatCards from './StatCards';
import { handleApiError } from '../services/apiService';
import { formatCurrency } from '../utils/documentTotals';

const ITEMS_PER_PAGE = 10;

export const actionButtonClass = 'inline-flex items-center px-3 py-2 text-sm font-medium rounded-lg border disabled:opacity-50 disabled:cursor-not-allowed';

export const formatDateTime = (date) =>
  new Date(date).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });

// List page shared by proforma invoices, sales orders, procurements and stock
// requests, newest first.
//  - fetchPage:     ({ page, limit, search?, ...filters }) => API response
//  - fetchStats:    () => API response with the numbers for the stat cards
//  - getStatCards:  (stats) => cards for StatCards
//  - refreshKey:    change it to load the list and stats again
//  - filters:       [{ name, label, allLabel, options: [{ value, label }] }] shows a
//                   dropdown for each, sent to fetchPage by name (optional)
//  - renderInfo:    (record) => content instead of the customer, date, total and creator
//  - renderBadges / renderMeta / renderActions / renderDetails: (record) => content
const SalesDocumentList = ({
  title,
  subtitle,
  documentName, // plural, e.g. "proforma invoices"
  addLabel,
  onAdd,
  searchPlaceholder,
  fetchPage,
  fetchStats,
  getStatCards,
  refreshKey,
  filters = [],
  getNumber,
  renderInfo,
  renderBadges,
  renderMeta,
  renderActions,
  renderDetails,
  error,
  successMessage
}) => {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState({ search: '', filters: {}, page: 1 });
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [expandedId, setExpandedId] = useState(null);
  const [stats, setStats] = useState(null);

  // Debounce the search box
  useEffect(() => {
    const timer = setTimeout(() => {
      const search = searchInput.trim();
      setQuery((prev) => (prev.search === search ? prev : { ...prev, search, page: 1 }));
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        setLoading(true);
        const params = { ...query.filters, page: query.page, limit: ITEMS_PER_PAGE };
        if (query.search) params.search = query.search;
        const response = await fetchPage(params);
        if (cancelled) return;
        setRecords(response.data.data);
        setTotalPages(response.data.pages);
        setTotal(response.data.total);
        setLoadError('');
      } catch (err) {
        if (!cancelled) setLoadError(err.userMessage || handleApiError(err).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [fetchPage, query, refreshKey]);

  // The cards are extra: if they fail to load, the list still works without them
  useEffect(() => {
    let cancelled = false;
    fetchStats()
      .then((response) => {
        if (!cancelled) setStats(response.data.data);
      })
      .catch((err) => {
        console.error(`Failed to load ${documentName} stats:`, err);
        if (!cancelled) setStats(null);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchStats, documentName, refreshKey]);

  const errorMessage = error || loadError;

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6 sm:mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-violet-800 to-violet-600 bg-clip-text text-transparent">
            {title}
          </h1>
          <p className="text-slate-600 mt-2 text-sm sm:text-base">{subtitle}</p>
        </div>
        <button
          onClick={onAdd}
          className="inline-flex items-center justify-center px-4 py-2 bg-gradient-to-r from-violet-500 to-violet-600 text-white rounded-xl hover:scale-105 transition-all duration-200 font-medium shadow-lg"
        >
          <PlusIcon className="w-5 h-5 mr-2" />
          {addLabel}
        </button>
      </div>

      {errorMessage && (
        <div role="alert" className="mb-4 bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-lg flex items-center">
          <ExclamationTriangleIcon className="w-5 h-5 mr-2 flex-shrink-0" />
          <span className="text-sm sm:text-base">{errorMessage}</span>
        </div>
      )}
      {successMessage && (
        <div role="status" className="mb-4 bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-lg flex items-center">
          <CheckCircleIcon className="w-5 h-5 mr-2 flex-shrink-0" />
          <span className="text-sm sm:text-base">{successMessage}</span>
        </div>
      )}

      {stats && <StatCards cards={getStatCards(stats)} />}

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-slate-400" />
          <input
            type="text"
            aria-label={`Search ${documentName}`}
            placeholder={searchPlaceholder}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full pl-10 pr-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:border-violet-500 bg-white/60"
          />
        </div>
        {filters.map(({ name, label, allLabel, options }) => (
          <select
            key={name}
            aria-label={label}
            value={query.filters[name] || ''}
            onChange={(e) => setQuery({
              ...query,
              filters: { ...query.filters, [name]: e.target.value || undefined },
              page: 1
            })}
            className="px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:border-violet-500 bg-white/60"
          >
            <option value="">{allLabel}</option>
            {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        ))}
      </div>

      <div className="bg-white/60 backdrop-blur-sm rounded-2xl shadow-xl border border-slate-200/50 overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-semibold text-slate-800">All {title}</h2>
          <span className="text-sm text-slate-600">{total} found</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-violet-600"></div>
            <span className="ml-3 text-slate-600">Loading {documentName}...</span>
          </div>
        ) : records.length === 0 ? (
          <div className="text-center py-12">
            <DocumentCheckIcon className="w-12 h-12 text-slate-400 mx-auto mb-4" />
            <p className="text-slate-600">
              {query.search || Object.values(query.filters).some(Boolean) ? `No ${documentName} match your search` : `No ${documentName} yet`}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {records.map((record) => {
              const isExpanded = expandedId === record._id;
              return (
                <div key={record._id} className="p-4 sm:p-6">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base sm:text-lg font-semibold text-slate-900">{getNumber(record)}</h3>
                        {renderBadges?.(record)}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
                        {renderInfo ? renderInfo(record) : (
                          <>
                            <span className="flex items-center"><UserIcon className="w-4 h-4 mr-2 text-slate-400" />{record.customerInfo.name} • {record.customerInfo.phone}</span>
                            <span className="flex items-center"><CalendarDaysIcon className="w-4 h-4 mr-2 text-slate-400" />{formatDateTime(record.createdAt)}</span>
                            <span className="flex items-center font-medium text-slate-900"><CurrencyDollarIcon className="w-4 h-4 mr-2 text-slate-400" />{formatCurrency(record.finalTotal)}</span>
                            <span className="flex items-center"><UserCircleIcon className="w-4 h-4 mr-2 text-slate-400" />Created by {record.createdBy.fullName}</span>
                          </>
                        )}
                        {renderMeta?.(record)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                      {renderActions(record)}
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : record._id)}
                        aria-expanded={isExpanded}
                        className="inline-flex items-center px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        {isExpanded ? <ChevronUpIcon className="w-4 h-4 mr-2" /> : <ChevronDownIcon className="w-4 h-4 mr-2" />}
                        {isExpanded ? 'Hide' : 'Details'}
                      </button>
                    </div>
                  </div>
                  {isExpanded && renderDetails(record)}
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

export default SalesDocumentList;
