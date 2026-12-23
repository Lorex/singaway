import type { FlightOffer, FlightSearchRequest, FlightSearchResponse } from '../types/flight';
import { flightIdentity, flownRoute, longerEnd, splitSearch } from './flightPlan';
import { followUps, routePairs, searchBudget, sharesAirport, splitOverlap } from './overlap';

export interface AreaProgress {
  /** Searches still unanswered. */
  waiting: number;
  /** Why searches failed, if any did. */
  failure?: string;
  /** Airports of the area searched so far. With an area at both ends these are routes. */
  done: number;
  total: number;
  /** The airport whose other flights are being looked up. */
  closer?: string;
  remaining?: Set<string>;
  capped?: boolean;
}

interface Answer {
  data?: FlightSearchResponse;
  error?: string;
  at: Date;
}

const routeOf = (offer: FlightOffer) => {
  const { origin, destination } = flownRoute(offer);
  return origin + destination;
};

function missingPairs(part: FlightSearchRequest, data: FlightSearchResponse) {
  if (data.offers.length < 300) return new Set<string>();
  const missing = new Set(routePairs(part));
  for (const offer of data.offers) missing.delete(routeOf(offer));
  return missing;
}

export function areaPlan(whole: FlightSearchRequest) {
  const parts = splitSearch(whole);
  const routes = sharesAirport(whole) ? new Set(parts.flatMap(routePairs)) : undefined;
  return { whole, parts: routes ? parts.slice(0, searchBudget) : parts, routes };
}

/** Reserve initial batches first. Replay answers in arrival order so that a slower
 * batch (or a retry) cannot displace work already started under the limit. */
export function areaQueue(plan: ReturnType<typeof areaPlan>, results: Record<string, Answer>) {
  const queue = new Map(plan.parts.map((part) => [JSON.stringify(part), part]));
  if (!plan.routes || queue.size >= searchBudget) return queue;
  const arrived = new Set<string>();
  function expand(key: string) {
    const part = queue.get(key);
    const data = results[key]?.data;
    if (!part || !data || queue.size >= searchBudget) return;
    for (const next of followUps(part, missingPairs(part, data))) {
      if (queue.size >= searchBudget) break;
      const id = JSON.stringify(next);
      queue.set(id, next);
      if (arrived.has(id)) expand(id); // already cached by an airport refinement
    }
  }
  for (const key of Object.keys(results)) {
    arrived.add(key);
    expand(key);
    if (queue.size >= searchBudget) break;
  }
  return queue;
}

export type AirportEnds = { origin: string; destination: string };
export function closerSearch(whole: FlightSearchRequest, ends: AirportEnds) {
  if (sharesAirport(whole)) {
    if (!ends.origin && !ends.destination) return [];
    return splitOverlap({
      ...whole, origin: ends.origin || whole.origin, destination: ends.destination || whole.destination,
    });
  }
  const end = longerEnd(whole);
  return ends[end] && whole[end]!.split(',').length > 3
    ? splitSearch({ ...whole, [end]: ends[end] }) : [];
}

/** Show the answers that have arrived as one list. */
export function mergeSearches(
  parts: FlightSearchRequest[],
  answers: (Answer | undefined)[],
  routes?: Set<string>,
  capped = false,
) {
  const arrived = answers.filter((a): a is Answer => !!a);
  const found = arrived.flatMap((a) => a.data ?? []);
  const failure = arrived.find((a) => a.error)?.error;
  const waiting = answers.length - arrived.length;
  const offers = uniqueFlights(found.flatMap((d) => d.offers));
  const remaining = new Set(routes);
  let total = 0;
  let done = 0;
  parts.forEach((part, i) => {
    const data = answers[i]?.data;
    const pairs = routePairs(part);
    total += pairs.length;
    if (!data) return;
    if (!routes) done += pairs.length;
    else {
      const missing = missingPairs(part, data);
      for (const pair of pairs) if (!missing.has(pair)) remaining.delete(pair);
    }
  });
  const progress: AreaProgress = routes
    ? { waiting, failure, done: routes.size - remaining.size, total: routes.size, remaining, capped }
    : { waiting, failure, done, total };
  // Nothing found yet is no result while other parts are on their way.
  const ready = offers.length > 0 || (found.length > 0 && !waiting && !failure);
  return {
    progress,
    at: arrived.at(-1)?.at,
    error: !ready && !waiting ? failure : undefined,
    data: ready
      ? {
          ...found[0],
          meta: { ...found[0].meta, starError: found.some((d) => d.meta.starError) },
          // Each part has its own insights, and none of them speaks for the whole area.
          priceInsights: null,
          offers,
        }
      : undefined,
  };
}

function uniqueFlights(offers: FlightOffer[], known = new Set<string>()) {
  return offers.filter((offer) => {
    const id = flightIdentity(offer);
    if (known.has(id)) return false;
    known.add(id);
    return true;
  });
}

/** Add the flights that a search of a single airport found and the area search left out. */
export function addOffers<T extends FlightSearchResponse>(data: T, more: FlightOffer[] = []): T {
  const known = new Set(data.offers.map(flightIdentity));
  const added = uniqueFlights(more, known);
  return added.length ? { ...data, offers: [...data.offers, ...added] } : data;
}

/** The cheapest fare for each airport at one end of the flights, the lowest first. */
export function airportFares(offers: FlightOffer[], end: 'origin' | 'destination') {
  const fares = new Map<string, number | null>();
  for (const offer of offers) {
    const code = flownRoute(offer)[end];
    const best = fares.get(code) ?? null;
    fares.set(code, offer.price === null ? best : Math.min(best ?? Infinity, offer.price));
  }
  return [...fares]
    .map(([code, price]) => ({ code, price }))
    .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
}
