import { useEffect, useState } from "react";
import { request } from "../../../shared/api/client";

/** Refresh the small live dashboard independently of catalog pagination and open document drawers. */
export default function useDashboardActivity({ preview, user, warehouse, setData }) {
  const [activityError, setActivityError] = useState("");
  useEffect(() => {
    if (preview || !user) return;
    let active = true;
    let busy = false;
    let controller;
    setActivityError("");
    // Avoid showing the previous warehouse's totals while the new request is pending.
    setData(current => ({ ...current, dashboard: null }));
    const refresh = async () => {
      if (!active || busy || document.visibilityState !== "visible") return;
      busy = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const dashboard = await request("/dashboard/" + (warehouse ? "?warehouse=" + warehouse : ""), {
          signal: controller.signal, cache: "no-store",
        });
        if (active) {
          setData(current => ({ ...current, dashboard }));
          setActivityError("");
        }
      } catch {
        if (active) setActivityError("Статистика тимчасово не оновлюється. Перевіряємо з’єднання із сервером…");
      } finally {
        clearTimeout(timeout);
        busy = false;
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      controller?.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [preview, user, warehouse, setData]);
  return activityError;
}
