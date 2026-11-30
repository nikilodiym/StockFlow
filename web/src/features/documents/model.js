/** Document rules shared by the documents page, the document drawer and the dashboard. */
import { ArrowDownToLine, ArrowLeftRight, FileText, Trash2 } from "lucide-react";

/**
 * A document with an open sync conflict is shown with the "conflict" status.
 * The status from the server is kept in `server_status` (reports count posted documents by it).
 */
export function markConflicts(documents, conflicts) {
  return documents.map((doc) => ({
    ...doc,
    server_status: doc.server_status ?? doc.status,
    status: conflicts.some(
      (c) => String(c.entity_id) === String(doc.id) && c.status === "open",
    )
      ? "conflict"
      : doc.server_status ?? doc.status,
  }));
}

/**
 * Status shown in the panel. The business status stays intact; only a posted document
 * received from a device is presented as synchronized.
 */
export function documentStatus(document) {
  if (document.status !== "posted") return document.status;
  return document.device != null || document.sync_status === "synced" || document.is_synced === true || document.is_synced === 1
    ? "synced"
    : "posted";
}

/** The document belongs to the warehouse as its source or (transfer) its destination. */
export const inWarehouse = (doc, warehouse) => !warehouse ||
  String(doc.warehouse) === String(warehouse) ||
  String(doc.destination_warehouse ?? doc.destination) === String(warehouse);

/** Lines of posted inventories where the count differs from the expected stock. */
export function inventoryDifferences(documents, warehouse) {
  return documents.filter(doc => doc.type === "inventory" &&
    (doc.server_status ?? doc.status) === "posted" && inWarehouse(doc, warehouse))
    .flatMap(doc => (doc.lines || []).filter(line => line.expected_quantity != null &&
      Number(line.quantity) !== Number(line.expected_quantity)).map(line => ({
        ...line, document: doc, difference: Number(line.quantity) - Number(line.expected_quantity),
      })));
}

export const openConflictOf = (conflicts, document) =>
  conflicts.find(
    (c) => String(c.entity_id) === String(document.id) && c.status === "open",
  );

export const typeIcon = (type) =>
  type === "writeoff"
    ? Trash2
    : type === "transfer"
      ? ArrowLeftRight
      : type === "receipt"
        ? ArrowDownToLine
        : FileText;

export const firstConflict = (documents) =>
  documents.find((d) => d.status === "conflict");
