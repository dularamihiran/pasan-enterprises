// Shared calculations for sales documents (quotations, proforma invoices).
// Unit prices are VAT inclusive: base price = unit price / (1 + VAT%).

const toNumber = (value, fallback = 0) => {
  const num = parseFloat(value);
  return Number.isFinite(num) ? num : fallback;
};

const round2 = (num) => Math.round(num * 100) / 100;

// Cleans the raw request values and computes all line amounts and totals.
// `lines` is in the same order as `items`.
const calculateDocumentTotals = ({ items = [], extras = [], discountAmount = 0 }) => {
  let subtotal = 0;
  let vatAmount = 0;

  const lines = items.map((item) => {
    const quantity = Math.max(1, parseInt(item.quantity, 10) || 1);
    const unitPrice = Math.max(0, toNumber(item.unitPrice));
    const vatPercentage = Math.min(100, Math.max(0, toNumber(item.vatPercentage, 18)));
    const warrantyMonths = Math.max(0, parseInt(item.warrantyMonths, 10) || 0);

    const lineBase = (unitPrice / (1 + vatPercentage / 100)) * quantity;
    const lineTotal = unitPrice * quantity;
    const lineVat = lineTotal - lineBase;

    subtotal += lineBase;
    vatAmount += lineVat;

    return {
      quantity,
      unitPrice,
      vatPercentage,
      warrantyMonths,
      basePrice: round2(lineBase),
      vatAmount: round2(lineVat),
      totalPrice: round2(lineTotal)
    };
  });

  const cleanExtras = (Array.isArray(extras) ? extras : [])
    .map((extra) => ({
      description: String(extra.description || '').trim(),
      amount: Math.max(0, toNumber(extra.amount))
    }))
    .filter((extra) => extra.description && extra.amount > 0);

  const extrasTotal = cleanExtras.reduce((sum, extra) => sum + extra.amount, 0);
  const totalBeforeDiscount = subtotal + vatAmount;
  const discount = Math.min(Math.max(0, toNumber(discountAmount)), totalBeforeDiscount);

  return {
    lines,
    extras: cleanExtras,
    totals: {
      subtotal: round2(subtotal),
      vatAmount: round2(vatAmount),
      discountAmount: round2(discount),
      extrasTotal: round2(extrasTotal),
      finalTotal: round2(totalBeforeDiscount - discount + extrasTotal)
    }
  };
};

module.exports = { calculateDocumentTotals };
