const { PAYMENT_METHODS } = require('../models/SalesOrder');
const { BadRequestError } = require('./errors');

const round2 = (num) => Math.round(num * 100) / 100;

const parseAmount = (value) => {
  const amount = round2(Number(value));
  if (!Number.isFinite(amount) || amount < 0) throw new BadRequestError('Enter a valid payment amount');
  return amount;
};

// { method, chequeNumber } from the request's payment method fields
const parsePaymentMethod = ({ paymentMethod, chequeNumber }) => {
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    throw new BadRequestError(`Invalid payment method. Must be one of: ${PAYMENT_METHODS.join(', ')}`);
  }
  const cheque = String(chequeNumber || '').trim();
  if (paymentMethod === 'cheque' && !cheque) {
    throw new BadRequestError('Cheque number is required when payment method is cheque');
  }
  return { method: paymentMethod, chequeNumber: paymentMethod === 'cheque' ? cheque : undefined };
};

// A payment of at most `balance`, as stored on sales orders
const buildPayment = (body, balance, user) => {
  const amount = parseAmount(body.amount);
  if (amount === 0) throw new BadRequestError('Payment amount must be greater than 0');
  if (amount > round2(balance)) throw new BadRequestError('Payment exceeds the remaining amount');
  return { amount, ...parsePaymentMethod(body), date: new Date(), recordedBy: user.fullName };
};

module.exports = { round2, parseAmount, parsePaymentMethod, buildPayment };
