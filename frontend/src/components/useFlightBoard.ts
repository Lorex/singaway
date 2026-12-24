import { useEffect, useMemo, useRef, useState } from 'react';
import { searchConcurrency, searchFlights } from '../api/client';
import type { FlightOffer, FlightSearchRequest, FlightSearchResponse } from '../types/flight';
import { flightIdentity, serviceIdentity, flownRoute, isWide } from '../utils/flightPlan';
import { addOffers, areaPlan, areaQueue, closerSearch, mergeSearches, type AirportEnds, type AreaProgress } from '../utils/areaSearch';
import { searchBudget, sharesAirport } from '../utils/overlap';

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
  service?: string;
  currency: string;
  route: string;
}

const filterRoute = (plan: FlightSearchRequest) =>
  JSON.stringify({ ...plan, currency: undefined });

/** `openJaw` searches the way back from the whole area too, instead of the airport of arrival. */
export function useFlightBoard(planned: FlightSearchRequest[], split: boolean, openJaw = false) {
  const [results, setResults] = useState<Record<string, Result>>({});
  const [choices, setChoices] = useState<Choice[]>([]);
  const running = useRef(new Set<string>());
  /** Airports chosen in the list of an area. */
  const [near, setNear] = useState<Record<string, AirportEnds[]>>({});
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
  // Airport refinements belong to the route, even when its currency changes.
  const routeKeys = planned.map(filterRoute);
  const plans = useMemo(
    () => areaKeys.map((key) => key ? areaPlan(JSON.parse(key)) : undefined),
    [areaKeys.join('\n')],
  );
  const areas = useMemo(() => plans.map((plan, i) => {
    if (!plan) return;
    const queue = areaQueue(plan, results);
    const capped = queue.size === searchBudget;
    const own = (near[routeKeys[i]] ?? []).map((ends) => ({
      code: ends.origin.includes(',') ? ends.destination : ends.destination.includes(',') ? ends.origin :
        [ends.origin, ends.destination].filter(Boolean).join(' → '),
      parts: closerSearch(plan.whole, ends),
    }));
    const automatic = [...queue.keys()];
    if (plan.routes) {
      for (const { parts } of own)
        for (const part of parts) queue.set(JSON.stringify(part), part);
    }
    const keys = [...queue.keys()];
    const merged = mergeSearches([...queue.values()], keys.map((key) => results[key]), plan.routes, capped);
    const refinements = own.map(({ code, parts }) => ({
      code, keys: parts.map((part) => JSON.stringify(part)),
    }));
    // On non-overlapping routes refinements never affect the original batch count.
    if (!plan.routes && merged.data) {
      const more = refinements.flatMap(({ keys }) => keys.flatMap((key) => results[key]?.data?.offers ?? []));
      merged.data = addOffers(merged.data, more);
    }
    return { keys, automatic, own: refinements, merged };
  }), [plans, near, results]);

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
    const result = !active ? undefined : area ? area.merged : results[key];
    const data = result?.data;
    const choice = choices[i];
    const repricing = choice && choice.currency !== plan.currency && choice.route === routeKeys[i];
    const exact = choice && (!repricing || choice.service)
      ? data?.offers.find((o) =>
          key === choice.key ? o.id === choice.id : flightIdentity(o) === choice.identity,
        )
      : undefined;
    const offer = exact ?? (repricing && choice.service
      ? data?.offers.find((o) => serviceIdentity(o) === choice.service)
      : undefined);
    selected.push(offer);
    const failed = keys.filter((k) => results[k]?.error);
    const progress: (AreaProgress & { retry: () => void }) | undefined =
      area
        ? {
            ...area.merged.progress,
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
      lost: repricing && active && !offer && !!data && !progress?.waiting &&
        !progress?.closer && !progress?.failure,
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
      const parts = new Set(areas.flatMap((area) => area?.automatic ?? []));
      for (const key of [...pending].sort((a, b) => +parts.has(a) - +parts.has(b))) {
        if (running.current.has(key)) continue;
        if (running.current.size >= searchConcurrency) break;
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
    next[i] = {
      key: columns[i].key, id: offer.id, identity: flightIdentity(offer),
      service: serviceIdentity(offer), currency: planned[i].currency, route: routeKeys[i],
    };
    setChoices(next);
  }
  /** Search every leg again, even when the trip is one that was looked up before. */
  const refresh = () => setResults({});
  /** Look up all flights of the airport that is chosen in the list of an area. */
  function lookCloser(i: number, end: keyof AirportEnds, code: string, opposite: string[]) {
    // Only refine the newly added airport. Group the other side into the existing
    // overlap batches, using stable keys regardless of the order of selection.
    const other = sharesAirport(planned[i]) ? [...opposite].sort().join(',') : '';
    const ends = end === 'origin' ? { origin: code, destination: other } : { origin: other, destination: code };
    if (!closerSearch(planned[i], ends).length) return;
    setNear((prev) => {
      const key = routeKeys[i];
      const seen = prev[key] ?? [];
      return seen.some((e) => e.origin === ends.origin && e.destination === ends.destination)
        ? prev : { ...prev, [key]: [...seen, ends] };
    });
  }
  return {
    columns, requests, selected, select, refresh, lookCloser,
    routeKeys,
  };
}
