import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// How often an already-resolved lookback is re-checked for a NEWER image (only the candidates newer
// than the one currently shown are probed, so this stays cheap).
const RECHECK_MS = 10 * 60_000;
const PROBE_TIMEOUT_MS = 15_000;

function probeImage(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => finish(false), PROBE_TIMEOUT_MS);
    function finish(ok: boolean) {
      window.clearTimeout(timer);
      img.onload = img.onerror = null;
      resolve(ok);
    }
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    img.src = url;
  });
}

// Index of the first of `urls[0..end)` that loads, tried newest-first, one at a time (so a
// found-early image doesn't fire requests for all the older ones) - `null` if none do.
async function firstLoading(urls: string[], end: number, isCancelled: () => boolean): Promise<number | null> {
  for (let i = 0; i < end; i += 1) {
    if (isCancelled()) return null;
    if (await probeImage(urls[i])) return i;
  }
  return null;
}

export type LookbackResult = number | null | undefined;

// For each list of candidate URLs (newest first): which one to show. A single-candidate list is
// always `0` with no probing (a plain URL behaves exactly as before). Otherwise `undefined` while
// probing, `null` if none loaded, or the index of the newest one that did. Keeps re-checking every
// RECHECK_MS for something newer, and re-probes from scratch whenever a list's URLs change (e.g.
// the date rolls over).
export function useImageLookback(candidateLists: string[][]): LookbackResult[] {
  const [results, setResults] = useState<Record<string, number | null>>({});
  const keys = candidateLists.map((urls) => urls.join('\n'));
  const listsRef = useRef(candidateLists);
  const resultsRef = useRef(results);
  // synced in a layout effect (not during render), which always runs before the probing effect below
  useLayoutEffect(() => {
    listsRef.current = candidateLists;
    resultsRef.current = results;
  });
  const keysKey = keys.join('\n\n');

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;

    const run = async (onlyNewer: boolean) => {
      const lists = listsRef.current.filter((urls) => urls.length > 1);
      await Promise.all(
        lists.map(async (urls) => {
          const key = urls.join('\n');
          const previous = resultsRef.current[key];
          if (!onlyNewer && previous !== undefined) return;
          const end = onlyNewer && previous !== undefined && previous !== null ? previous : urls.length;
          if (end === 0) return;
          const found = await firstLoading(urls, end, isCancelled);
          if (cancelled || (onlyNewer && found === null)) return;
          setResults((current) => {
            if (current[key] === found) return current;
            // drop results for lists no longer shown (e.g. yesterday's URLs) so this doesn't grow forever
            const live = new Set(listsRef.current.map((list) => list.join('\n')));
            const next: Record<string, number | null> = { [key]: found };
            for (const [k, v] of Object.entries(current)) if (live.has(k) && k !== key) next[k] = v;
            return next;
          });
        }),
      );
    };

    void run(false);
    const timer = window.setInterval(() => void run(true), RECHECK_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [keysKey]);

  return candidateLists.map((urls, i) => (urls.length <= 1 ? 0 : results[keys[i]]));
}
