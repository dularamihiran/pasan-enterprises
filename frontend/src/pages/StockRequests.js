import { useState } from 'react';
import {
  ArrowPathIcon,
  CalendarDaysIcon,
  ChatBubbleLeftIcon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  HashtagIcon,
  PencilSquareIcon,
  TruckIcon,
  UserCircleIcon
} from '@heroicons/react/24/outline';
import SalesDocumentList, { actionButtonClass, formatDateTime } from '../components/SalesDocumentList';
import StockRequestForm from '../components/StockRequestForm';
import StockRequestStatusModal from '../components/StockRequestStatusModal';
import { PRIORITIES, STOCK_REQUEST_STATUSES, getPriority, getStatus } from '../constants/stockRequests';
import { stockRequestAPI } from '../services/apiService';

const getStatCards = (stats) => [
  { title: 'Pending Approval', value: stats.pendingCount, icon: ClockIcon, gradient: 'from-amber-500 to-amber-600' },
  { title: 'Approved, To Be Ordered', value: stats.approvedCount, icon: CheckCircleIcon, gradient: 'from-green-500 to-green-600' },
  { title: 'Urgent, Not Ordered Yet', value: stats.urgentCount, icon: ExclamationTriangleIcon, gradient: 'from-red-500 to-red-600' },
  { title: 'Ordered', value: stats.orderedCount, icon: TruckIcon, gradient: 'from-blue-500 to-blue-600' }
];

const FILTERS = [
  { name: 'status', label: 'Filter by status', allLabel: 'All Statuses', options: STOCK_REQUEST_STATUSES },
  { name: 'priority', label: 'Filter by priority', allLabel: 'All Priorities', options: PRIORITIES }
];

const Badge = ({ className, children }) => (
  <span className={`text-xs font-medium px-2 py-1 rounded-full ${className}`}>{children}</span>
);

const StatusBadge = ({ value }) => {
  const { label, className } = getStatus(value);
  return <Badge className={className}>{label}</Badge>;
};

const PriorityBadge = ({ value }) => {
  const { label, className } = getPriority(value);
  return <Badge className={className}>{label} Priority</Badge>;
};

const InfoItem = ({ icon: Icon, children }) => (
  <span className="flex items-center min-w-0"><Icon className="w-4 h-4 mr-2 text-slate-400 flex-shrink-0" />{children}</span>
);

const Info = ({ stockRequest }) => {
  const latestNote = stockRequest.statusHistory.filter(({ note }) => note).at(-1);
  return (
    <>
      <InfoItem icon={HashtagIcon}>{stockRequest.requestNumber}</InfoItem>
      <InfoItem icon={CalendarDaysIcon}>{formatDateTime(stockRequest.createdAt)}</InfoItem>
      <InfoItem icon={UserCircleIcon}>Requested by {stockRequest.createdBy.fullName}</InfoItem>
      {latestNote && (
        <InfoItem icon={ChatBubbleLeftIcon}>
          <span className="line-clamp-1 break-all">{latestNote.changedBy}: {latestNote.note}</span>
        </InfoItem>
      )}
    </>
  );
};

const Details = ({ stockRequest }) => (
  <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-600">
    <div className="bg-slate-50 rounded-lg p-4 break-words min-w-0">
      <h4 className="font-medium text-slate-900 mb-2">Purpose / Note</h4>
      <p className="whitespace-pre-line">{stockRequest.note || '-'}</p>
    </div>
    <div className="bg-slate-50 rounded-lg p-4 break-words min-w-0">
      <h4 className="font-medium text-slate-900 mb-2">Status History</h4>
      {stockRequest.statusHistory.length === 0 ? <p>Waiting for approval</p> : (
        <ul className="space-y-3">
          {stockRequest.statusHistory.map((change, index) => (
            <li key={index}>
              <StatusBadge value={change.status} />
              <span className="ml-2">{change.changedBy} • {formatDateTime(change.changedAt)}</span>
              {change.note && <p className="mt-1 whitespace-pre-line">{change.note}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  </div>
);

// Machines requested from the employee in China, who orders them from the
// suppliers. Records only: not linked to the inventory or any other page.
const StockRequests = () => {
  // Open form: {} to add a request, { stockRequest } to edit one
  const [form, setForm] = useState(null);
  const [statusRequest, setStatusRequest] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [successMessage, setSuccessMessage] = useState('');

  const openForm = (value) => {
    setSuccessMessage('');
    setForm(value);
  };

  const openStatus = (stockRequest) => {
    setSuccessMessage('');
    setStatusRequest(stockRequest);
  };

  const handleSaved = (message) => {
    setSuccessMessage(message);
    setForm(null);
    setStatusRequest(null);
    setRefreshKey((key) => key + 1);
  };

  return (
    <>
      <SalesDocumentList
        title="Stock Requests"
        subtitle="Machines requested to be ordered from China. These are not purchase orders and do not change the inventory."
        documentName="stock requests"
        addLabel="New Request"
        onAdd={() => openForm({})}
        searchPlaceholder="Search by machine, request number, purpose or requested by..."
        fetchPage={stockRequestAPI.getAll}
        fetchStats={stockRequestAPI.getStats}
        getStatCards={getStatCards}
        refreshKey={refreshKey}
        filters={FILTERS}
        getNumber={(stockRequest) => `${stockRequest.machineName} × ${stockRequest.quantity}`}
        renderBadges={(stockRequest) => (
          <>
            <StatusBadge value={stockRequest.status} />
            <PriorityBadge value={stockRequest.priority} />
          </>
        )}
        renderInfo={(stockRequest) => <Info stockRequest={stockRequest} />}
        renderActions={(stockRequest) => (
          <>
            <button
              onClick={() => openStatus(stockRequest)}
              className={`${actionButtonClass} text-white bg-violet-600 border-violet-600 hover:bg-violet-700`}
            >
              <ArrowPathIcon className="w-4 h-4 mr-2" />
              Update Status
            </button>
            {stockRequest.status === 'pending' && (
              <button
                onClick={() => openForm({ stockRequest })}
                className={`${actionButtonClass} text-slate-700 bg-white border-slate-300 hover:bg-slate-50`}
              >
                <PencilSquareIcon className="w-4 h-4 mr-2" />
                Edit
              </button>
            )}
          </>
        )}
        renderDetails={(stockRequest) => <Details stockRequest={stockRequest} />}
        successMessage={successMessage}
      />
      {form && (
        <StockRequestForm
          stockRequest={form.stockRequest}
          onClose={() => setForm(null)}
          onSaved={({ requestNumber }) => handleSaved(`Stock request ${requestNumber} saved`)}
        />
      )}
      {statusRequest && (
        <StockRequestStatusModal
          stockRequest={statusRequest}
          onClose={() => setStatusRequest(null)}
          onSaved={({ requestNumber, status }) => handleSaved(`${requestNumber} is now marked as ${getStatus(status).label}`)}
        />
      )}
    </>
  );
};

export default StockRequests;
