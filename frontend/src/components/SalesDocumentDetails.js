import { formatCurrency } from '../utils/documentTotals';

const Detail = ({ label, value }) =>
  value ? <p><span className="font-medium text-slate-700">{label}:</span> {value}</p> : null;

// Expanded view of a saved proforma invoice or sales order. Sections that only
// one of them has are passed as children.
const SalesDocumentDetails = ({ record, children }) => {
  const { customerInfo, items, extras } = record;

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
          <div className="flex justify-between"><span>Subtotal (excl. VAT):</span><span>{formatCurrency(record.subtotal)}</span></div>
          <div className="flex justify-between"><span>VAT:</span><span>{formatCurrency(record.vatAmount)}</span></div>
          {record.discountAmount > 0 && (
            <div className="flex justify-between"><span>Discount:</span><span>-{formatCurrency(record.discountAmount)}</span></div>
          )}
          {extras.map((extra, index) => (
            <div key={index} className="flex justify-between gap-4"><span>{extra.description}:</span><span>{formatCurrency(extra.amount)}</span></div>
          ))}
          <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1">
            <span>Final Total:</span><span className="text-green-600">{formatCurrency(record.finalTotal)}</span>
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

      {children}
    </div>
  );
};

export default SalesDocumentDetails;
