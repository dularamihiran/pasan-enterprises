// Default terms and conditions for a new proforma invoice, one term per line.
// They can be edited on each proforma invoice before saving; changing this
// list only affects proforma invoices created afterwards.
export const DEFAULT_PROFORMA_TERMS = [
  'This proforma invoice is valid for one week from the date of issue.',
  'Your confirmation is required by a purchase order.',
  '30% advance payment should be made when placing the order.',
  'Advance payments made to confirm orders are non-refundable under any circumstance. If any further arrangements are required, please contact us in advance prior to shipping.',
  'The prices above are at the present dollar rate and will stay the same after you confirm the order. If the VAT or dollar rate increases, or additional taxes are imposed by the time of delivery, those rates will be added to the total cost accordingly.',
  'Delivery time is 45-60 days after confirming the order.',
  'The balance payment should be made in full on delivery, in cash or by a cheque drawn to the account name of "P.E. INDUSTRIAL AUTOMATION (PVT). LTD".'
].join('\n');

export const MAX_TERMS_LENGTH = 5000;
