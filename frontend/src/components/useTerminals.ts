import { useEffect, useMemo, useState } from 'react';
import { fetchTerminals } from '../api/client';
import type { FlightOffer, FlightSegment } from '../types/flight';
import { listedSegments, type KnownTerminals } from '../utils/operations';

const wait = (seconds: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, seconds * 1000);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** The most flights the server accepts in one request. */
const perRequest = 300;

/** Routes looked up at the same time. */
const parallel = 4;

/** Fill in the terminals of every listed flight: the stored ones first, then route by route. */
export function useTerminals(offers: FlightOffer[]) {
  const [known, setKnown] = useState<Record<string, KnownTerminals>>({});
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const listed = useMemo(() => listedSegments(offers), [offers]);
  const signature = [...listed.keys()].join();
  useEffect(() => {
    if (!listed.size) return;
    const request = new AbortController();
    const { signal } = request;
    async function load(entries: [string, FlightSegment][], refresh: boolean) {
      const { terminals, ...status } = await fetchTerminals(
        entries.map(([, s]) => s),
        refresh,
        signal,
      );
      const found = entries.flatMap(([id], i) => (terminals[i] ? [[id, terminals[i]] as const] : []));
      if (!signal.aborted && found.length)
        setKnown((old) => ({ ...old, ...Object.fromEntries(found) }));
      return { ...status, found: new Map(found) };
    }
    async function run() {
      const all = [...listed];
      const found = new Map<string, KnownTerminals | null>();
      for (let i = 0; i < all.length; i += perRequest)
        for (const entry of (await load(all.slice(i, i + perRequest), false)).found) found.set(...entry);
      if (signal.aborted) return;
      const routes = new Map<string, [string, FlightSegment][]>();
      for (const entry of all) {
        if (found.get(entry[0])?.fresh) continue;
        const id = entry[1].originCode + entry[1].destinationCode;
        routes.set(id, [...(routes.get(id) ?? []), entry]);
      }
      const left = new Set([...routes.values()].flatMap((r) => r.map(([id]) => id)));
      setPending(new Set(left));
      const queue = [...routes.values()];
      let failed = false;
      async function next(): Promise<void> {
        const route = queue.shift();
        if (!route || failed) return;
        let result = await load(route, true);
        if (result.retryAfter && result.retryAfter <= 60 && !signal.aborted) {
          await wait(result.retryAfter + 1, signal);
          if (!signal.aborted) result = await load(route, true);
        }
        if (signal.aborted) return;
        for (const [id] of route) left.delete(id);
        // The server only reports failures that apply to the remaining routes as well.
        if (result.error) {
          failed = true;
          return;
        }
        setPending(new Set(left));
        return next();
      }
      await Promise.all(Array.from({ length: parallel }, next));
    }
    run()
      .catch(() => {})
      .finally(() => {
        if (!signal.aborted) setPending(new Set());
      });
    return () => request.abort();
    // The signature covers the flights; a new array with the same flights needs no request.
  }, [signature]);
  return { known, pending };
}
