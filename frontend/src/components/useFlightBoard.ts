import { useEffect, useMemo, useRef, useState } from 'react';
import { searchFlights } from '../api/client';
import type { FlightOffer, FlightSearchRequest, FlightSearchResponse } from '../types/flight';
import { flightIdentity, flownRoute, isWide, longerEnd, splitSearch } from '../utils/flightPlan';
import { addOffers, mergeSearches, type AreaProgress } from '../utils/areaSearch';

interface Result {
  data?: FlightSearchResponse;
  error?: string;
  /** When the answer arrived. */
  at: Date;
}

interface Choice {
  key: string;
  id: string;
  identity: string;
}

/** Searches of an area under way at the same time. The next one is sent when one is answered. */
const partsAtOnce = 6;

/** With no more airports than this, the search of an area finds every cheap flight by itself. */
const fewAirports = 3;

/** `openJaw` searches the way back from the whole area too, instead of the airport of arrival. */
export function useFlightBoard(planned: FlightSearchRequest[], split: boolean, openJaw = false) {
  const [results, setResults] = useState<Record<string, Result>>({});
  const [choices, setChoices] = useState<Choice[]>([]);
  const running = useRef(new Set<string>());
  /** Airports chosen in the list of an area. */
  const [near, setNear] = useState<Record<string, string[]>>({});
  const forget = (keys: string[]) =>
    setResults((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([key]) => !keys.includes(key))),
    );

  // An area is searched in parts. On one ticket this is only possible for the first leg: once a
  // flight is chosen, its own airports are used for the way back.
  const wide = isWide(planned[0]);
  const areaKeys = planned.map((plan, i) =>
    isWide(plan) && (!i || openJaw)
      ? JSON.stringify(split ? plan : { ...plan, legIndex: 0 })
      : '',
  );
  const areas = useMemo(
    () =>
      areaKeys.map((areaKey) => {
        if (!areaKey) return;
        const whole: FlightSearchRequest = JSON.parse(areaKey);
        const all = splitSearch(whole);
        // Searches of many airports leave out some flights. Choosing one airport looks up all of
        // its own, and these stay in the list whichever airport is chosen next.
        const end = longerEnd(whole);
        const closer = whole[end]!.split(',').length > fewAirports ? (near[areaKey] ?? []) : [];
        const own = closer.map((code) => ({
          code,
          keys: splitSearch({ ...whole, [end]: code }).map((part) => JSON.stringify(part)),
        }));
        return { all, own, keys: all.map((part) => JSON.stringify(part)) };
      }),
    [areaKeys.join('\n'), near],
  );
  const merged = useMemo(
    () =>
      areas.map((area) => {
        if (!area) return;
        const all = mergeSearches(area.all, area.keys.map((key) => results[key]));
        const more = area.own.flatMap(({ keys }) =>
          keys.flatMap((key) => results[key]?.data?.offers ?? []),
        );
        return { ...all, data: all.data && addOffers(all.data, more) };
      }),
    [areas, results],
  );

  const pending: string[] = [];
  const selected: (FlightOffer | undefined)[] = [];
  const requests: FlightSearchRequest[] = [];
  const columns = planned.map((plan, i) => {
    const previous = selected[i - 1];
    let base = plan;
    const area = areas[i];
    if (wide && !area && i && selected[0]) {
      const { origin, destination } = flownRoute(selected[0]);
      base = split
        ? { ...plan, origin: destination, destination: origin }
        : { ...plan, origin, destination };
    }
    requests.push(base);
    const enabled = (split && !wide) || !i || openJaw || !!previous;
    const missingToken = !split && !!i && !!previous && !previous.departureToken;
    const key = area
      ? areaKeys[i]
      : JSON.stringify(
          split
            ? base
            : { ...base, legIndex: i, departureToken: previous?.departureToken ?? undefined },
        );
    const keys = area ? area.keys : [key];
    const active = enabled && !missingToken;
    if (active) pending.push(...keys.filter((k) => !results[k]));
    const looking = area?.own.filter((o) => o.keys.some((k) => !results[k])) ?? [];
    pending.push(...looking.flatMap((o) => o.keys.filter((k) => !results[k])));
    const result = !active ? undefined : area ? merged[i] : results[key];
    const data = result?.data;
    const choice = choices[i];
    const offer = choice
      ? data?.offers.find((o) =>
          key === choice.key ? o.id === choice.id : flightIdentity(o) === choice.identity,
        )
      : undefined;
    selected.push(offer);
    const failed = keys.filter((k) => results[k]?.error);
    const progress: (AreaProgress & { retry: () => void }) | undefined =
      merged[i]
        ? {
            ...merged[i]!.progress,
            closer: looking[0]?.code,
            retry: () => forget(failed),
          }
        : undefined;
    return {
      key,
      data,
      at: result?.at,
      offer,
      enabled,
      progress,
      error: missingToken ? '這班航班無法接續查詢，請改選前一段航班。' : result?.error,
      retry: missingToken ? undefined : () => forget(area ? failed : [key]),
    };
  });

  // Debounce quick preference edits. A late response is only visible under
  // its own request key, never under a different cabin or passenger count.
  useEffect(() => {
    if (!pending.length) return;
    const timer = setTimeout(() => {
      // Single routes go first, so that the way back does not wait for the rest of an area.
      const parts = new Set(areas.flatMap((area) => area?.keys ?? []));
      for (const key of [...pending].sort((a, b) => +parts.has(a) - +parts.has(b))) {
        if (running.current.has(key)) continue;
        if (parts.has(key) && running.current.size >= partsAtOnce) break;
        running.current.add(key);
        searchFlights(JSON.parse(key))
          .then((data) => setResults((prev) => ({ ...prev, [key]: { data, at: new Date() } })))
          .catch((err) =>
            setResults((prev) => ({
              ...prev,
              [key]: {
                error: err instanceof Error ? err.message : '航班查詢失敗',
                at: new Date(),
              },
            })),
          )
          .finally(() => running.current.delete(key));
      }
    }, 150);
    return () => clearTimeout(timer);
    // Every answer makes room for the next part, even one to an earlier search.
  }, [JSON.stringify(pending), results]);

  function select(i: number, offer: FlightOffer) {
    if (selected[i] === offer) return;
    // Flights back from an area belong to the airport of the first flight.
    const next = split && (openJaw || !wide || i) ? [...choices] : choices.slice(0, i);
    next[i] = { key: columns[i].key, id: offer.id, identity: flightIdentity(offer) };
    setChoices(next);
  }
  /** Search every leg again, even when the trip is one that was looked up before. */
  const refresh = () => setResults({});
  /** Look up all flights of the airport that is chosen in the list of an area. */
  function lookCloser(i: number, ends: { origin: string; destination: string }) {
    const code = ends[longerEnd(planned[i])];
    if (code)
      setNear((prev) => ({
        ...prev,
        [areaKeys[i]]: [...new Set([...(prev[areaKeys[i]] ?? []), code])],
      }));
  }
  return { columns, requests, selected, select, refresh, lookCloser };
}
