import type { FlightOffer, FlightSearchRequest, FlightSearchResponse } from '../types/flight';
import { flightIdentity, flownRoute } from './flightPlan';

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
}

interface Answer {
  data?: FlightSearchResponse;
  error?: string;
  at: Date;
}

const list = (codes = '') => codes.split(',');

/** Show the answers that have arrived as one list. */
export function mergeSearches(parts: FlightSearchRequest[], answers: (Answer | undefined)[]) {
  const arrived = answers.filter((a): a is Answer => !!a);
  const found = arrived.flatMap((a) => a.data ?? []);
  const failure = arrived.find((a) => a.error)?.error;
  const waiting = answers.length - arrived.length;
  const offers: FlightOffer[] = found.flatMap((d) => d.offers);
  const routes = (some: FlightSearchRequest[]) =>
    some.reduce((sum, p) => sum + list(p.origin).length * list(p.destination).length, 0);
  // With an area at one end only, the number of routes is the number of airports.
  const searched = parts.filter((_, i) => answers[i]?.data);
  const progress: AreaProgress = {
    waiting,
    failure,
    done: routes(searched),
    total: routes(parts),
  };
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

/** Add the flights that a search of a single airport found and the area search left out. */
export function addOffers(data: FlightSearchResponse, more: FlightOffer[] = []) {
  const known = new Set(data.offers.map(flightIdentity));
  const added = more.filter((o) => !known.has(flightIdentity(o)));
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
