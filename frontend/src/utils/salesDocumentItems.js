import { machineAPI } from '../services/apiService';

const sortSerials = (serials = []) =>
  [...serials].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

// What can be used of a machine. Serial numbers reserved by sales orders are left
// out, except those of the given sales order (when editing or converting it).
export const getMachineStock = (machine, salesOrderId) => {
  const reserved = (machine.reservedSerialNumbers || []).filter((r) => r.salesOrderId !== salesOrderId);
  const reservedSerials = reserved.map((r) => r.serialNumber);
  return {
    stock: Math.max(0, machine.quantity - reserved.length),
    reservedCount: reserved.length,
    availableSerialNumbers: sortSerials(machine.availableSerialNumbers).filter((sn) => !reservedSerials.includes(sn))
  };
};

// e.g. "Stock: 2 (+1 reserved)"
export const formatStock = ({ stock, reservedCount }) =>
  `Stock: ${stock}${reservedCount > 0 ? ` (+${reservedCount} reserved)` : ''}`;

// Prepares the items of a saved document (proforma invoice / sales order) for
// a form: adds the current stock and serial numbers of each machine, and drops
// what is no longer available. Every change is explained in `warnings`.
//  - salesOrderId: the sales order being edited or converted, if any
export const loadDocumentItems = async (documentItems, salesOrderId) => {
  const machines = await Promise.all(documentItems.map(async (item) => {
    try {
      const response = await machineAPI.getById(item.machineId);
      return response.data.data;
    } catch (err) {
      if (err.response?.status === 404) return null;
      throw err;
    }
  }));

  const items = [];
  const warnings = [];
  documentItems.forEach((item, index) => {
    const machine = machines[index];
    if (!machine) {
      warnings.push(`${item.name} is no longer in the inventory, so it was not added.`);
      return;
    }

    const machineStock = getMachineStock(machine, salesOrderId);
    const { availableSerialNumbers } = machineStock;
    const serialNumbers = item.serialNumbers.filter((sn) => availableSerialNumbers.includes(sn));
    item.serialNumbers.filter((sn) => !availableSerialNumbers.includes(sn)).forEach((sn) => {
      const reservation = machine.reservedSerialNumbers?.find((r) => r.serialNumber === sn);
      const reason = reservation ? `is reserved for sales order ${reservation.salesOrderNumber}` : 'is no longer in stock';
      warnings.push(`${item.name}: ${sn} ${reason} and was removed. Please select another serial number.`);
    });

    items.push({
      machineId: machine._id,
      itemId: machine.itemId,
      name: machine.name,
      category: machine.category,
      stock: machineStock.stock,
      reservedCount: machineStock.reservedCount,
      description: item.description || '',
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      vatPercentage: item.vatPercentage,
      warrantyMonths: item.warrantyMonths,
      availableSerialNumbers,
      serialNumbers
    });
  });

  return { items, warnings };
};
