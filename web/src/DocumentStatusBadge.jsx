import { Badge } from "./ui";
import { statuses } from "./data";
import { documentStatus } from "./documentStatus";

const tones = { draft: "gray", cancelled: "gray", conflict: "red", posted: "yellow", synced: "green" };

export default function DocumentStatusBadge({ document }) {
  const status = documentStatus(document);
  return <Badge tone={tones[status] || "gray"}>{statuses[status] || status}</Badge>;
}
