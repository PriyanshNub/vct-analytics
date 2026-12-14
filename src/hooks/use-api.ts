"use client";

import { useEffect, useState } from "react";

type Params = Record<string, string | number | boolean | null | undefined>;

/** Builds "/api/x?a=1&b=2", leaving out filters that are switched off. */
export function buildUrl(path: string, params: Params = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== false && value !== "") query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

/**
 * Fetches JSON and refetches whenever the URL changes. The previous data
 * stays on screen while the next request is in flight, and a request that has
 * been superseded is aborted so a slow old response can't overwrite a new one.
 * Pass null to fetch nothing.
 */
export function useApi<T>(url: string | null): { data: T | null; loading: boolean } {
  const [result, setResult] = useState<{ url: string | null; data: T | null }>({ url: null, data: null });

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();

    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<T>) : null))
      .then((data) => setResult({ url, data }))
      .catch(() => {
        if (!controller.signal.aborted) setResult({ url, data: null });
      });

    return () => controller.abort();
  }, [url]);

  return { data: result.data, loading: url !== null && result.url !== url };
}
