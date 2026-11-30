// The business status stays intact; only a posted document received from a
// device is presented as synchronized in the web panel.
export function documentStatus(document) {
  if (document.status !== "posted") return document.status;
  return document.device != null || document.sync_status === "synced" || document.is_synced === true || document.is_synced === 1
    ? "synced"
    : "posted";
}
