import { useState } from 'react';
import {
  ArrowDownTrayIcon,
  ArrowRightIcon,
  BanknotesIcon,
  CalendarDaysIcon,
  CheckCircleIcon,
  ClockIcon
} from '@heroicons/react/24/outline';
import ProformaInvoiceForm from '../components/ProformaInvoiceForm';
import SalesDocumentDetails from '../components/SalesDocumentDetails';
import SalesDocumentList, { actionButtonClass } from '../components/SalesDocumentList';
import { proformaInvoiceAPI } from '../services/apiService';
import { downloadProformaInvoicePDF } from '../services/salesDocumentPdf';
import { formatCurrency } from '../utils/documentTotals';

const Terms = ({ text }) => (
  <div className="bg-slate-50 rounded-lg p-4">
    <h4 className="font-medium text-slate-900 mb-2">Terms & Conditions</h4>
    <ol className="list-decimal pl-5 space-y-1">
      {text.split('\n').map((term) => term.trim()).filter(Boolean).map((term, index) => <li key={index}>{term}</li>)}
    </ol>
  </div>
);

const getStatCards = (stats) => [
  {
    title: `${new Date().toLocaleString('en-US', { month: 'long' })} Proforma Invoices`,
    value: stats.thisMonthCount,
    icon: CalendarDaysIcon,
    gradient: 'from-blue-500 to-blue-600'
  },
  { title: 'Awaiting Conversion', value: stats.awaitingCount, icon: ClockIcon, gradient: 'from-orange-500 to-orange-600' },
  { title: 'Value Awaiting Conversion', value: formatCurrency(stats.awaitingValue), icon: BanknotesIcon, gradient: 'from-violet-500 to-violet-600' },
  { title: 'Converted to Sales Orders', value: stats.convertedCount, icon: CheckCircleIcon, gradient: 'from-green-500 to-green-600' }
];

// onConvert(proforma) opens the Sales Orders page, auto-filled from the proforma invoice
const ProformaInvoices = ({ onConvert }) => {
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);

  const handleDownload = async (proforma) => {
    setDownloadingId(proforma._id);
    const result = await downloadProformaInvoicePDF(proforma);
    setError(result.success ? '' : result.message);
    setDownloadingId(null);
  };

  const handleCreated = async (proforma) => {
    const result = await downloadProformaInvoicePDF(proforma);
    if (result.success) {
      setSuccessMessage(`Proforma invoice ${proforma.proformaNumber} saved and downloaded`);
    } else {
      setError(`Proforma invoice ${proforma.proformaNumber} was saved, but the PDF failed to generate. Use its PDF button to try again.`);
    }
    setShowForm(false);
  };

  if (showForm) {
    return <ProformaInvoiceForm onBack={() => setShowForm(false)} onCreated={handleCreated} />;
  }

  return (
    <SalesDocumentList
      title="Proforma Invoices"
      subtitle="View, download and create proforma invoices"
      documentName="proforma invoices"
      addLabel="Add Proforma Invoice"
      onAdd={() => {
        setError('');
        setSuccessMessage('');
        setShowForm(true);
      }}
      searchPlaceholder="Search by proforma number, customer, phone, machine, serial number or created by..."
      fetchPage={proformaInvoiceAPI.getAll}
      fetchStats={proformaInvoiceAPI.getStats}
      getStatCards={getStatCards}
      getNumber={(proforma) => proforma.proformaNumber}
      renderBadges={(proforma) => proforma.salesOrderNumber && (
        <span className="text-xs font-medium px-2 py-1 rounded-full bg-green-100 text-green-700">
          Converted to {proforma.salesOrderNumber}
        </span>
      )}
      renderActions={(proforma) => (
        <>
          {!proforma.salesOrderNumber && (
            <button
              onClick={() => onConvert(proforma)}
              className={`${actionButtonClass} text-white bg-violet-600 border-violet-600 hover:bg-violet-700`}
            >
              <ArrowRightIcon className="w-4 h-4 mr-2" />
              Convert to Sales Order
            </button>
          )}
          <button
            onClick={() => handleDownload(proforma)}
            disabled={downloadingId === proforma._id}
            className={`${actionButtonClass} text-violet-700 bg-violet-50 border-violet-200 hover:bg-violet-100`}
          >
            <ArrowDownTrayIcon className="w-4 h-4 mr-2" />
            {downloadingId === proforma._id ? 'Generating...' : 'PDF'}
          </button>
        </>
      )}
      renderDetails={(proforma) => (
        <SalesDocumentDetails record={proforma}>
          <Terms text={proforma.termsAndConditions} />
        </SalesDocumentDetails>
      )}
      error={error}
      successMessage={successMessage}
    />
  );
};

export default ProformaInvoices;
