export const inWarehouse = (doc, warehouse) => !warehouse ||
  String(doc.warehouse) === String(warehouse) ||
  String(doc.destination_warehouse ?? doc.destination) === String(warehouse);

export function inventoryDifferences(documents, warehouse) {
  return documents.filter(doc => doc.type === "inventory" &&
    (doc.server_status ?? doc.status) === "posted" && inWarehouse(doc, warehouse))
    .flatMap(doc => (doc.lines || []).filter(line => line.expected_quantity != null &&
      Number(line.quantity) !== Number(line.expected_quantity)).map(line => ({
        ...line, document: doc, difference: Number(line.quantity) - Number(line.expected_quantity),
      })));
}

export function chartScale(values) {
  const max = Math.max(0, ...values.map(Number));
  if (!max) return 10;
  const power = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / power) * power;
}
