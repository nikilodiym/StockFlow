import { statuses } from "../../../shared/lib/dictionaries";
import { Badge } from "../../../shared/ui";
import { documentStatus } from "../model";

const tones = { draft: "gray", cancelled: "gray", conflict: "red", posted: "yellow", synced: "green" };

/** One status badge for a document (list, drawer). */
export default function DocumentStatusBadge({ document }) {
  const status = documentStatus(document);
  return <Badge tone={tones[status] || "gray"}>{statuses[status] || status}</Badge>;
}
