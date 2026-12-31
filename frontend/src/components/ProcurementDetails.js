import {
  ITEM_CONDITIONS,
  PAYMENT_STATUSES,
  SHIPPING_METHODS,
  formatDate,
  formatMoney,
  getCountDifference,
  getOption,
  isEntered
} from '../constants/procurements';
import { formatDateTime } from './SalesDocumentList';
import { formatCurrency } from '../utils/documentTotals';

const Detail = ({ label, value }) => (
  <p><span className="font-medium text-slate-700">{label}:</span> {value || '-'}</p>
);

const Section = ({ title, children }) => (
  <div className="bg-slate-50 rounded-lg p-4 space-y-1 break-words min-w-0">
    <h4 className="font-medium text-slate-900 mb-2">{title}</h4>
    {children}
  </div>
);

// Expanded view of a purchase order on the Procurements page
const ProcurementDetails = ({ procurement }) => {
  const { supplier = {}, shipping = {}, items, currency, orderAmount, exchangeRate, paidAmount } = procurement;
  const date = (value) => (value ? formatDate(value) : '');

  return (
    <div className="mt-4 pt-4 border-t border-slate-200 space-y-4 text-sm text-slate-600">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Section title="Supplier">
          <Detail label="Name" value={supplier.name} />
          <Detail label="Contact Person" value={supplier.contactPerson} />
          <Detail label="Phone / WeChat" value={supplier.phone} />
          <Detail label="Email" value={supplier.email} />
          <Detail label="Address" value={supplier.address} />
          <Detail label="Supplier Invoice No" value={procurement.supplierReference} />
        </Section>
        <Section title="Payment">
          <Detail label="Order Amount" value={isEntered(orderAmount) && formatMoney(orderAmount, currency)} />
          {currency !== 'LKR' && (
            <>
              <Detail label="Exchange Rate" value={exchangeRate && `1 ${currency} = Rs. ${exchangeRate}`} />
              <Detail label="Amount in Rupees" value={isEntered(orderAmount) && exchangeRate && formatCurrency(orderAmount * exchangeRate)} />
            </>
          )}
          <Detail label="Payment Status" value={getOption(PAYMENT_STATUSES, procurement.paymentStatus)?.label} />
          {isEntered(paidAmount) && <Detail label="Paid" value={formatMoney(paidAmount, currency)} />}
          {isEntered(paidAmount) && isEntered(orderAmount) && (
            <Detail label="Balance" value={formatMoney(orderAmount - paidAmount, currency)} />
          )}
        </Section>
        <Section title="Shipping">
          <Detail label="Method" value={getOption(SHIPPING_METHODS, shipping.method)?.label} />
          <Detail label="Shipping Company" value={shipping.company} />
          <Detail label="Tracking / Container / BL No" value={shipping.trackingNumber} />
          <Detail label="Dispatched" value={date(shipping.dispatchDate)} />
          <Detail label="Expected Arrival" value={date(shipping.expectedArrivalDate)} />
          <Detail label="Arrived" value={date(shipping.arrivalDate)} />
        </Section>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2">Machine</th>
              <th className="px-4 py-2 text-right">Unit Price</th>
              <th className="px-4 py-2 text-right">Ordered</th>
              <th className="px-4 py-2 text-right">Received</th>
              <th className="px-4 py-2">Condition</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {items.map((item) => (
              <tr key={item._id} className="align-top">
                <td className="px-4 py-3 min-w-[200px]">
                  <p className="font-medium text-slate-900">{item.name}</p>
                  {item.details && <p className="text-xs mt-1 whitespace-pre-line">{item.details}</p>}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">{isEntered(item.unitPrice) ? formatMoney(item.unitPrice, currency) : '-'}</td>
                <td className="px-4 py-3 text-right">{item.orderedQuantity}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {isEntered(item.receivedQuantity) ? item.receivedQuantity : '-'}
                  {getCountDifference(item) && <p className="text-xs text-amber-700">{getCountDifference(item)}</p>}
                </td>
                <td className="px-4 py-3 min-w-[140px]">
                  <span className={item.condition && item.condition !== 'good' ? 'text-red-700 font-medium' : ''}>
                    {getOption(ITEM_CONDITIONS, item.condition)?.label || '-'}
                  </span>
                  {item.conditionNotes && <p className="text-xs mt-1">{item.conditionNotes}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {procurement.notes && (
        <Section title="Notes"><p className="whitespace-pre-line">{procurement.notes}</p></Section>
      )}
      <p className="text-xs">
        Added {formatDateTime(procurement.createdAt)} by {procurement.createdBy.fullName}
        {procurement.lastEditedAt && ` • Last updated ${formatDateTime(procurement.lastEditedAt)} by ${procurement.lastEditedBy}`}
      </p>
    </div>
  );
};

export default ProcurementDetails;
