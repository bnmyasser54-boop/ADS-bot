import { useCallback, useEffect, useState } from "react";

import { VIEWS, type View } from "@/lib/pages";

function readHash(): View {
  const hash = window.location.hash.slice(1);
  return VIEWS.find((view) => view === hash) ?? "dashboard";
}

/** Keeps the current view in the URL hash so a reload lands on the same page. */
export function useView() {
  const [view, setView] = useState(readHash);

  useEffect(() => {
    const sync = () => setView(readHash());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const navigate = useCallback((next: View) => {
    window.location.hash = next;
  }, []);

  return [view, navigate] as const;
}
