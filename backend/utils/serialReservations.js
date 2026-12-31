const Machine = require('../models/Machine');
const { BadRequestError } = require('./errors');

// A sales order reserves the serial numbers selected on it. Reserved serial
// numbers stay in the machine's availableSerialNumbers (the unit is still in
// stock), but no other sale or sales order can use them.

const getReservedByOthers = (machine, salesOrderId) =>
  (machine.reservedSerialNumbers || []).filter((r) => String(r.salesOrderId) !== String(salesOrderId));

// Serial numbers in stock that can be used by the given sales order, or by
// anyone when salesOrderId is not given
const getFreeSerials = (machine, salesOrderId) => {
  const reserved = new Set(getReservedByOthers(machine, salesOrderId).map((r) => r.serialNumber));
  return (machine.availableSerialNumbers || []).filter((sn) => !reserved.has(sn));
};

// Why the given serial numbers can't be used, or '' if they all can
const getSerialsError = (machine, serials, salesOrderId) => {
  const reserved = getReservedByOthers(machine, salesOrderId).filter((r) => serials.includes(r.serialNumber));
  if (reserved.length > 0) {
    const list = reserved.map((r) => `${r.serialNumber} (sales order ${r.salesOrderNumber})`).join(', ');
    return `${machine.name}: serial number(s) already reserved: ${list}`;
  }
  const available = machine.availableSerialNumbers || [];
  const notAvailable = serials.filter((sn) => !available.includes(sn));
  return notAvailable.length > 0
    ? `${machine.name}: serial number(s) not available in stock: ${notAvailable.join(', ')}`
    : '';
};

// Both must run in the same transaction as the change to the sales order.
// timestamps: false - reserving is not an edit of the machine itself.
const releaseSerials = (salesOrderId, session) =>
  Machine.updateMany(
    { 'reservedSerialNumbers.salesOrderId': salesOrderId },
    { $pull: { reservedSerialNumbers: { salesOrderId } } },
    { session, timestamps: false }
  );

const reserveSerials = async (salesOrder, session) => {
  for (const { machineId, name, serialNumbers } of salesOrder.items) {
    if (serialNumbers.length === 0) continue;

    const { modifiedCount } = await Machine.updateOne(
      {
        _id: machineId,
        availableSerialNumbers: { $all: [...serialNumbers] },
        'reservedSerialNumbers.serialNumber': { $nin: [...serialNumbers] }
      },
      {
        $push: {
          reservedSerialNumbers: {
            $each: serialNumbers.map((serialNumber) => ({
              serialNumber,
              salesOrderId: salesOrder._id,
              salesOrderNumber: salesOrder.salesOrderNumber
            }))
          }
        }
      },
      { session, timestamps: false }
    );
    if (modifiedCount !== 1) {
      throw new BadRequestError(`${name}: a selected serial number was just sold or reserved by another sales order. Please select again.`);
    }
  }
};

module.exports = { getReservedByOthers, getFreeSerials, getSerialsError, releaseSerials, reserveSerials };
