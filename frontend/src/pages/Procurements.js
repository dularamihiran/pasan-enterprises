import { useState } from 'react';
import {
  ArrowPathIcon,
  BanknotesIcon,
  BuildingStorefrontIcon,
  CalendarDaysIcon,
  ClipboardDocumentListIcon,
  CubeIcon,
  CurrencyDollarIcon,
  ExclamationTriangleIcon,
  PencilSquareIcon,
  TruckIcon
} from '@heroicons/react/24/outline';
import ProcurementDetails from '../components/ProcurementDetails';
import ProcurementForm from '../components/ProcurementForm';
import ProcurementStatusModal from '../components/ProcurementStatusModal';
import SalesDocumentList, { actionButtonClass } from '../components/SalesDocumentList';
import {
  PAYMENT_STATUSES,
  PROCUREMENT_STATUSES,
  canHaveReceived,
  formatDate,
  formatMoney,
  getCountDifference,
  getOption,
  isEntered
} from '../constants/procurements';
import { procurementAPI } from '../services/apiService';
import { formatCurrency } from '../utils/documentTotals';

const getStatCards = (stats) => [
  { title: 'Open Orders (Not Fully Received)', value: stats.openCount, icon: ClipboardDocumentListIcon, gradient: 'from-blue-500 to-blue-600' },
  { title: 'Shipped, On the Way', value: stats.shippedCount, icon: TruckIcon, gradient: 'from-violet-500 to-violet-600' },
  { title: 'Late Arrivals', value: stats.lateCount, icon: ExclamationTriangleIcon, gradient: 'from-red-500 to-red-600' },
  { title: 'Not Fully Paid', value: stats.notFullyPaidCount, icon: BanknotesIcon, gradient: 'from-orange-500 to-orange-600' }
];

const FILTERS = [
  { name: 'status', label: 'Filter by status', allLabel: 'All Statuses', options: PROCUREMENT_STATUSES }
];

const Badge = ({ className, children }) => (
  <span className={`text-xs font-medium px-2 py-1 rounded-full ${className}`}>{children}</span>
);

const isLate = ({ status, shipping }) =>
  !canHaveReceived(status) && shipping?.expectedArrivalDate &&
  new Date(shipping.expectedArrivalDate) < new Date().setHours(0, 0, 0, 0);

const Badges = ({ procurement }) => {
  const status = getOption(PROCUREMENT_STATUSES, procurement.status);
  const payment = getOption(PAYMENT_STATUSES, procurement.paymentStatus);
  // While more goods are expected, a lower count is not a problem yet
  const hasProblem = procurement.items.some((item) =>
    (item.condition && item.condition !== 'good') || (procurement.status === 'received' && getCountDifference(item)));
  return (
    <>
      <Badge className={status.className}>{status.label}</Badge>
      <Badge className={payment.className}>{payment.label}</Badge>
      {isLate(procurement) && <Badge className="bg-red-100 text-red-700">Late</Badge>}
      {hasProblem && <Badge className="bg-amber-100 text-amber-800">Check Received Goods</Badge>}
    </>
  );
};

const InfoItem = ({ icon: Icon, children, className = '' }) => (
  <span className={`flex items-center ${className}`}><Icon className="w-4 h-4 mr-2 text-slate-400 flex-shrink-0" />{children}</span>
);

const Info = ({ procurement }) => {
  const { supplier, shipping, items, orderAmount, currency, exchangeRate } = procurement;
  const ordered = items.reduce((sum, item) => sum + item.orderedQuantity, 0);
  const received = items.reduce((sum, item) => sum + (item.receivedQuantity || 0), 0);
  const hasReceived = items.some((item) => isEntered(item.receivedQuantity));
  const arrival = shipping?.arrivalDate
    ? `Arrived ${formatDate(shipping.arrivalDate)}`
    : shipping?.expectedArrivalDate && `Expected ${formatDate(shipping.expectedArrivalDate)}`;

  return (
    <>
      <InfoItem icon={BuildingStorefrontIcon}>{supplier?.name || 'No supplier entered'}</InfoItem>
      {procurement.orderDate && <InfoItem icon={CalendarDaysIcon}>Ordered {formatDate(procurement.orderDate)}</InfoItem>}
      <InfoItem icon={CubeIcon}>
        {ordered} {ordered === 1 ? 'machine' : 'machines'} ordered{hasReceived && ` • ${received} received`}
      </InfoItem>
      {isEntered(orderAmount) && (
        <InfoItem icon={CurrencyDollarIcon} className="font-medium text-slate-900">
          {formatMoney(orderAmount, currency)}{exchangeRate > 0 && ` (${formatCurrency(orderAmount * exchangeRate)})`}
        </InfoItem>
      )}
      {arrival && <InfoItem icon={TruckIcon}>{arrival}</InfoItem>}
      {procurement.salesOrderNumber && (
        <InfoItem icon={ClipboardDocumentListIcon}>For {procurement.salesOrderNumber} • {procurement.customerName}</InfoItem>
      )}
    </>
  );
};

// Records of the machines purchased from suppliers abroad. Does not change the inventory.
const Procurements = () => {
  // Open form: {} to add a purchase order, { procurement } to edit one
  const [form, setForm] = useState(null);
  const [statusProcurement, setStatusProcurement] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [successMessage, setSuccessMessage] = useState('');

  const openForm = (value) => {
    setSuccessMessage('');
    setForm(value);
  };

  const handleSaved = (procurement) => {
    setSuccessMessage(`Purchase order ${procurement.procurementNumber} saved`);
    setForm(null);
  };

  const handleStatusSaved = (procurement) => {
    setSuccessMessage(`${procurement.procurementNumber} is now marked as ${getOption(PROCUREMENT_STATUSES, procurement.status).label}`);
    setStatusProcurement(null);
    setRefreshKey((key) => key + 1);
  };

  if (form) {
    return <ProcurementForm procurement={form.procurement} onBack={() => setForm(null)} onSaved={handleSaved} />;
  }

  return (
    <>
      <SalesDocumentList
        title="Procurements"
        subtitle="Records of machine purchase orders. These do not change the inventory."
        documentName="purchase orders"
        addLabel="Add Purchase Order"
        onAdd={() => openForm({})}
        searchPlaceholder="Search by order number, supplier, machine, sales order, customer or tracking number..."
        fetchPage={procurementAPI.getAll}
        fetchStats={procurementAPI.getStats}
        getStatCards={getStatCards}
        refreshKey={refreshKey}
        filters={FILTERS}
        getNumber={(procurement) => procurement.procurementNumber}
        renderBadges={(procurement) => <Badges procurement={procurement} />}
        renderInfo={(procurement) => <Info procurement={procurement} />}
        renderActions={(procurement) => (
          <>
            <button
              onClick={() => setStatusProcurement(procurement)}
              className={`${actionButtonClass} text-white bg-violet-600 border-violet-600 hover:bg-violet-700`}
            >
              <ArrowPathIcon className="w-4 h-4 mr-2" />
              Update Status
            </button>
            <button
              onClick={() => openForm({ procurement })}
              className={`${actionButtonClass} text-slate-700 bg-white border-slate-300 hover:bg-slate-50`}
            >
              <PencilSquareIcon className="w-4 h-4 mr-2" />
              Edit
            </button>
          </>
        )}
        renderDetails={(procurement) => <ProcurementDetails procurement={procurement} />}
        successMessage={successMessage}
      />
      {statusProcurement && (
        <ProcurementStatusModal
          procurement={statusProcurement}
          onClose={() => setStatusProcurement(null)}
          onSaved={handleStatusSaved}
        />
      )}
    </>
  );
};

export default Procurements;
