import { useState } from 'react';
import {
  ArrowDownTrayIcon,
  ArrowRightIcon,
  BanknotesIcon,
  ClipboardDocumentListIcon,
  DocumentCheckIcon,
  ExclamationTriangleIcon,
  PencilSquareIcon,
  ScaleIcon
} from '@heroicons/react/24/outline';
import AddPaymentModal from '../components/AddPaymentModal';
import SalesDocumentDetails from '../components/SalesDocumentDetails';
import SalesDocumentList, { actionButtonClass, formatDateTime } from '../components/SalesDocumentList';
import SalesOrderEditForm from '../components/SalesOrderEditForm';
import SalesOrderForm from '../components/SalesOrderForm';
import { formatPaymentMethod } from '../constants/payments';
import { salesOrderAPI } from '../services/apiService';
import { downloadSalesOrderPDF } from '../services/salesDocumentPdf';
import { formatCurrency } from '../utils/documentTotals';

const formatDate = (date) =>
  new Date(date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

const STATUS_BADGES = {
  pending: { label: 'Payment Pending', className: 'bg-red-100 text-red-700' },
  partial: { label: 'Partially Paid', className: 'bg-orange-100 text-orange-700' },
  full: { label: 'Fully Paid', className: 'bg-green-100 text-green-700' }
};

// All four only cover orders that are not invoiced yet
const getStatCards = (stats) => [
  { title: 'Open Orders (Not Invoiced)', value: stats.openCount, icon: ClipboardDocumentListIcon, gradient: 'from-blue-500 to-blue-600' },
  { title: 'Received for Open Orders', value: formatCurrency(stats.paidAmount), icon: BanknotesIcon, gradient: 'from-green-500 to-green-600' },
  { title: 'Balance to Collect', value: formatCurrency(stats.balanceAmount), icon: ScaleIcon, gradient: 'from-orange-500 to-orange-600' },
  { title: 'Overdue Payments', value: stats.overdueCount, icon: ExclamationTriangleIcon, gradient: 'from-red-500 to-red-600' }
];

const StatusBadge = ({ salesOrder }) => {
  const { label, className } = salesOrder.invoiceNumber
    ? { label: `Invoiced: ${salesOrder.invoiceNumber}`, className: 'bg-blue-100 text-blue-700' }
    : STATUS_BADGES[salesOrder.paymentStatus];
  return <span className={`text-xs font-medium px-2 py-1 rounded-full ${className}`}>{label}</span>;
};

const PaymentRecords = ({ salesOrder }) => (
  <div className="bg-slate-50 rounded-lg p-4">
    <h4 className="font-medium text-slate-900 mb-2">Payments</h4>
    {salesOrder.payments.length === 0 ? (
      <p>No payments received yet</p>
    ) : (
      <ul className="divide-y divide-slate-200">
        {salesOrder.payments.map((payment, index) => (
          <li key={index} className="py-2 flex flex-wrap justify-between gap-x-6 gap-y-1">
            <span>{formatDateTime(payment.date)}</span>
            <span>{formatPaymentMethod(payment.method, payment.chequeNumber)}</span>
            <span className="text-xs self-center">by {payment.recordedBy}</span>
            <span className="font-medium text-green-700">{formatCurrency(payment.amount)}</span>
          </li>
        ))}
      </ul>
    )}
    <div className="border-t border-slate-200 mt-2 pt-2 space-y-1">
      <div className="flex justify-between"><span>Total Paid:</span><span>{formatCurrency(salesOrder.paidAmount)}</span></div>
      <div className="flex justify-between font-bold text-slate-900"><span>Balance:</span><span>{formatCurrency(salesOrder.remainingAmount)}</span></div>
      {salesOrder.remainingAmount > 0 && salesOrder.dueDate && <p>Due by {formatDate(salesOrder.dueDate)}</p>}
      {salesOrder.expectedDeliveryDate && <p>Expected delivery: {formatDate(salesOrder.expectedDeliveryDate)}</p>}
      {salesOrder.lastEditedAt && <p>Last edited {formatDateTime(salesOrder.lastEditedAt)} by {salesOrder.lastEditedBy}</p>}
    </div>
  </div>
);

//  - proforma:             proforma invoice being converted; opens the auto-filled form
//  - onConvert(salesOrder) opens the Sell Item page to complete the invoice
const SalesOrders = ({ proforma, onConvert }) => {
  // Open form: { proforma? } to add a sales order, { salesOrder } to edit one
  const [form, setForm] = useState(() => (proforma ? { proforma } : null));
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);

  const handleDownload = async (salesOrder) => {
    setDownloadingId(salesOrder._id);
    const result = await downloadSalesOrderPDF(salesOrder);
    setError(result.success ? '' : result.message);
    setDownloadingId(null);
  };

  const handleCreated = async (salesOrder) => {
    const result = await downloadSalesOrderPDF(salesOrder);
    if (result.success) {
      setSuccessMessage(`Sales order ${salesOrder.salesOrderNumber} saved and downloaded`);
    } else {
      setError(`Sales order ${salesOrder.salesOrderNumber} was saved, but the PDF failed to generate. Use its PDF button to try again.`);
    }
    setForm(null);
  };

  const handleEdited = (salesOrder) => {
    setForm(null);
    setSuccessMessage(`Sales order ${salesOrder.salesOrderNumber} updated. Use its PDF button to download the new version.`);
  };

  const openForm = (value) => {
    setError('');
    setSuccessMessage('');
    setForm(value);
  };

  const handlePaymentSaved = (salesOrder) => {
    setPaymentOrder(null);
    setError('');
    setSuccessMessage(salesOrder.remainingAmount === 0
      ? `Payment recorded. ${salesOrder.salesOrderNumber} is fully paid.`
      : `Payment recorded for ${salesOrder.salesOrderNumber}. Balance: ${formatCurrency(salesOrder.remainingAmount)}`);
    setRefreshKey((key) => key + 1);
  };

  if (form?.salesOrder) {
    return <SalesOrderEditForm salesOrder={form.salesOrder} onBack={() => setForm(null)} onSaved={handleEdited} />;
  }
  if (form) {
    return <SalesOrderForm proforma={form.proforma} onBack={() => setForm(null)} onCreated={handleCreated} />;
  }

  return (
    <>
      <SalesDocumentList
        title="Sales Orders"
        subtitle="Record payments and convert orders to invoices"
        documentName="sales orders"
        addLabel="Add Sales Order"
        onAdd={() => openForm({})}
        searchPlaceholder="Search by sales order, proforma or invoice number, customer, phone, machine or serial number..."
        fetchPage={salesOrderAPI.getAll}
        fetchStats={salesOrderAPI.getStats}
        getStatCards={getStatCards}
        refreshKey={refreshKey}
        getNumber={(salesOrder) => salesOrder.salesOrderNumber}
        renderBadges={(salesOrder) => <StatusBadge salesOrder={salesOrder} />}
        renderMeta={(salesOrder) => (
          <>
            {salesOrder.proformaNumber && (
              <span className="flex items-center"><DocumentCheckIcon className="w-4 h-4 mr-2 text-slate-400" />Proforma {salesOrder.proformaNumber}</span>
            )}
            {(!salesOrder.invoiceNumber || salesOrder.remainingAmount > 0) && (
              <span className="flex items-center"><BanknotesIcon className="w-4 h-4 mr-2 text-slate-400" />
                Paid {formatCurrency(salesOrder.paidAmount)} • Balance {formatCurrency(salesOrder.remainingAmount)}
                {salesOrder.invoiceNumber && ' (collect in Past Orders)'}
              </span>
            )}
          </>
        )}
        renderActions={(salesOrder) => (
          <>
            {!salesOrder.invoiceNumber && salesOrder.remainingAmount > 0 && (
              <button
                onClick={() => setPaymentOrder(salesOrder)}
                className={`${actionButtonClass} text-white bg-green-600 border-green-600 hover:bg-green-700`}
              >
                <BanknotesIcon className="w-4 h-4 mr-2" />
                Add Payment
              </button>
            )}
            {!salesOrder.invoiceNumber && (
              <>
                <button
                  onClick={() => onConvert(salesOrder)}
                  className={`${actionButtonClass} text-white bg-violet-600 border-violet-600 hover:bg-violet-700`}
                >
                  <ArrowRightIcon className="w-4 h-4 mr-2" />
                  Convert to Invoice
                </button>
                <button
                  onClick={() => openForm({ salesOrder })}
                  className={`${actionButtonClass} text-slate-700 bg-white border-slate-300 hover:bg-slate-50`}
                >
                  <PencilSquareIcon className="w-4 h-4 mr-2" />
                  Edit
                </button>
              </>
            )}
            <button
              onClick={() => handleDownload(salesOrder)}
              disabled={downloadingId === salesOrder._id}
              className={`${actionButtonClass} text-violet-700 bg-violet-50 border-violet-200 hover:bg-violet-100`}
            >
              <ArrowDownTrayIcon className="w-4 h-4 mr-2" />
              {downloadingId === salesOrder._id ? 'Generating...' : 'PDF'}
            </button>
          </>
        )}
        renderDetails={(salesOrder) => (
          <SalesDocumentDetails record={salesOrder}>
            <PaymentRecords salesOrder={salesOrder} />
          </SalesDocumentDetails>
        )}
        error={error}
        successMessage={successMessage}
      />
      {paymentOrder && (
        <AddPaymentModal
          salesOrder={paymentOrder}
          onClose={() => setPaymentOrder(null)}
          onSaved={handlePaymentSaved}
        />
      )}
    </>
  );
};

export default SalesOrders;
