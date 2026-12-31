import { formatPaymentMethod } from '../constants/payments';
import { formatCurrency } from '../utils/documentTotals';

// Shown on the Sell Item page, in place of the machine browser, while a sales
// order is being converted to an invoice
const SalesOrderConversionPanel = ({ salesOrder, loading, warnings, shortages, onCancel }) => (
  <div className="bg-white/60 backdrop-blur-sm rounded-2xl shadow-xl border border-slate-200/50 p-4 sm:p-6 text-sm text-slate-600 space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-lg sm:text-xl font-bold text-slate-800">Sales Order {salesOrder.salesOrderNumber}</h3>
        {salesOrder.proformaNumber && <p>From proforma invoice {salesOrder.proformaNumber}</p>}
      </div>
      <button onClick={onCancel} className="px-3 py-1.5 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50">
        Cancel Conversion
      </button>
    </div>

    <p>
      Machines, prices, charges and payments come from the sales order. To change them, edit the sales order first.
      Select the serial numbers, check the customer and delivery details, then complete the sale.
    </p>

    {loading && <p>Loading machines...</p>}
    {[...warnings, ...shortages].length > 0 && (
      <div role="status" className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 rounded-lg space-y-1">
        {[...warnings, ...shortages].map((message) => <p key={message}>{message}</p>)}
      </div>
    )}

    <div className="bg-slate-50 rounded-lg p-4">
      <h4 className="font-medium text-slate-900 mb-2">Payments Received</h4>
      {salesOrder.payments.length === 0 && <p>No payments received yet</p>}
      {salesOrder.payments.map((payment, index) => (
        <div key={index} className="flex flex-wrap justify-between gap-x-4 py-1">
          <span>{new Date(payment.date).toLocaleDateString('en-GB')}</span>
          <span>{formatPaymentMethod(payment.method, payment.chequeNumber)}</span>
          <span className="font-medium text-slate-900">{formatCurrency(payment.amount)}</span>
        </div>
      ))}
      <div className="flex justify-between border-t border-slate-200 mt-2 pt-2 font-bold text-slate-900">
        <span>Total Paid:</span>
        <span className="text-green-600">{formatCurrency(salesOrder.paidAmount)}</span>
      </div>
      {salesOrder.remainingAmount > 0 && (
        <div className="flex justify-between font-bold text-orange-700">
          <span>Balance:</span>
          <span>{formatCurrency(salesOrder.remainingAmount)}</span>
        </div>
      )}
    </div>
  </div>
);

export default SalesOrderConversionPanel;
