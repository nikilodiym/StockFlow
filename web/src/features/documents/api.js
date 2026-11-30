import { request } from "../../shared/api/client";

/** Post a draft (managers of its warehouse); returns the saved document. */
export const postDocument = (documentId) =>
  request(`/documents/${documentId}/post/`, { method: "POST" });

/** decision: "kept_local" | "kept_server" */
export const resolveConflict = (conflictId, decision) =>
  request(`/sync/conflicts/${conflictId}/resolve/`, {
    method: "POST",
    body: JSON.stringify({ decision }),
  });
