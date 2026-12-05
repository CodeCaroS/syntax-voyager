"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

/**
 * Reads one query parameter in the browser only. The server snapshot is
 * always empty, so a page that uses this stays static (cacheable and
 * back/forward-cache eligible) and hydrates without a mismatch; the value
 * appears right after hydration.
 */
export function useSearchParam(name: string): string | undefined {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  return new URLSearchParams(search).get(name) ?? undefined;
}
