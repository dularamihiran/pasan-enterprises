// Live totals for the sales document forms. Mirrors backend/utils/documentTotals.js,
// which computes the values that are actually saved.
// Unit prices are VAT inclusive: base price = unit price / (1 + VAT%).

export const toNumber = (value) => {
  const num = parseFloat(value);
  return Number.isFinite(num) ? num : 0;
};

export const getLineAmounts = (item) => {
  const quantity = toNumber(item.quantity);
  const total = toNumber(item.unitPrice) * quantity;
  const base = total / (1 + toNumber(item.vatPercentage) / 100);
  return { base, vat: total - base, total };
};

export const getDocumentTotals = ({ items, extras, discountAmount }) => {
  const lines = items.map(getLineAmounts);
  const subtotal = lines.reduce((sum, line) => sum + line.base, 0);
  const vatAmount = lines.reduce((sum, line) => sum + line.vat, 0);
  const totalBeforeDiscount = lines.reduce((sum, line) => sum + line.total, 0);
  const discount = Math.min(Math.max(0, toNumber(discountAmount)), totalBeforeDiscount);
  const extrasTotal = extras
    .filter((extra) => extra.description.trim())
    .reduce((sum, extra) => sum + Math.max(0, toNumber(extra.amount)), 0);

  return {
    subtotal,
    vatAmount,
    totalBeforeDiscount,
    discount,
    extrasTotal,
    finalTotal: totalBeforeDiscount - discount + extrasTotal
  };
};

export const formatCurrency = (amount) =>
  `Rs. ${toNumber(amount).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
