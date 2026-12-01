import { useEffect } from "react";

/**
 * Keeps collections and document statuses fresh: a quiet reload every 15 seconds while the tab is
 * visible, and when the user comes back to it. Paused while a dialog is open.
 */
export default function useAutoRefresh({ load, preview, user, paused }) {
  useEffect(() => {
    if (preview || !user) return;
    const refresh = () => {
      if (document.visibilityState === "visible" && !paused) void load(true);
    };
    const timer = setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, preview, user, paused]);
}
