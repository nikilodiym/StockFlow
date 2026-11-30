/** Left navigation built from app/routes.js (users page only for admins) and the server status card. */
import { CircleCheck, WifiOff } from "lucide-react";
import { useAdmin } from "../state/AdminProvider";
import { ROUTES } from "../routes";
import { Brand } from "../../shared/ui";

export default function Sidebar({ mobileOpen }) {
  const { page, go, admin, data, preview, user } = useAdmin();
  const online = preview || data.health?.status === "ok";
  const badge = (id) =>
    (id === "documents" && data.documents.some((d) => d.status === "conflict")) ||
    (id === "users" && data.requests.length > 0);
  return (
    <aside className={`sidebar ${mobileOpen ? "mobile-open" : ""}`}>
      <Brand />
      <nav>
        {ROUTES.filter((r) => admin || !r.adminOnly).map(({ id, label, icon: Icon }) => (
          <button key={id} className={page === id ? "active" : ""} onClick={() => go(id)}>
            <Icon size={24} strokeWidth={1.6} />
            <span>{label}</span>
            {badge(id) && <span className="nav-count">1</span>}
          </button>
        ))}
      </nav>
      <div className={`server-card ${online ? "" : "offline"}`}>
        <div>{online ? <CircleCheck size={22} /> : <WifiOff size={22} />}
          <span>{online ? "Сервер онлайн" : "Сервер недоступний"}</span>
        </div>
        <small>{preview ? "192.168.1.100:8080 · 24 мс" : `${new URL(import.meta.env.VITE_API_URL || "/api", location.origin).host}${data.health ? ` · ${data.health.latency} мс` : ""}`}</small>
        <small>{preview ? "HTTPS · сесія JWT активна" : `Сесія JWT ${user ? "активна" : "завершена"}`}</small>
      </div>
    </aside>
  );
}
