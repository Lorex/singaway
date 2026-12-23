import { marketingFlights } from '../utils/marketingFlights';
import { routeKey } from '../utils/operations';
import { planBooking } from '../utils/bookingPlan';
import { flightIdentity } from '../utils/flightPlan';
import { findWholeTrip, soldTogether, type WholeTrip } from '../utils/wholeTrip';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fetchBookingOptions, searchFlights } from '../api/client';
import type {
  BookingOptionsResponse,
  FlightOffer,
  FlightSearchRequest,
  FlightSearchResponse,
} from '../types/flight';

type QuoteSource = {
  lookup: (key: string) => Promise<BookingOptionsResponse>;
  ready: Map<string, BookingOptionsResponse>;
  selected: (FlightOffer | undefined)[];
  results: { data?: FlightSearchResponse }[];
  requests: FlightSearchRequest[];
  whole?: WholeState;
};
/** `null` when the chosen flights are booked one by one. */
type WholeState = WholeTrip | 'pending' | null;
const Quotes = createContext<QuoteSource | null>(null);

export function BookingQuotes({
  requests,
  results,
  selected,
  together,
  children,
}: {
  requests: FlightSearchRequest[];
  selected: (FlightOffer | undefined)[];
  results: { data?: FlightSearchResponse }[];
  /** Searches of the whole trip, one per leg, when `requests` are independent one-way searches. */
  together?: FlightSearchRequest[];
  children: ReactNode;
}) {
  // Scope requests to this search. The detail cards and the sidebar share even
  // an in-flight request, and a failed request can be retried on reopening.
  const [ready, setReady] = useState(() => new Map<string, BookingOptionsResponse>());
  const lookup = useMemo(() => {
    const cache = new Map<string, Promise<BookingOptionsResponse>>();
    return (key: string) => {
      let pending = cache.get(key);
      if (!pending) {
        pending = fetchBookingOptions(JSON.parse(key))
          .then((quotes) => {
            setReady((previous) => new Map(previous).set(key, quotes));
            return quotes;
          })
          .catch((error) => {
            cache.delete(key);
            throw error;
          });
        cache.set(key, pending);
      }
      return pending;
    };
  }, []);
  const [trips, setTrips] = useState<Record<string, WholeTrip | null>>({});
  const running = useRef(new Set<string>());
  const chosen = selected.filter((o): o is FlightOffer => !!o);
  const tripKey = together && chosen.length === together.length
    ? JSON.stringify([together, chosen.map(flightIdentity)]) : '';
  useEffect(() => {
    if (!tripKey || !together || tripKey in trips || running.current.has(tripKey)) return;
    running.current.add(tripKey);
    // Look up each leg meanwhile, so that its platforms are ready if the whole trip is not sold as one.
    chosen.forEach((offer, i) => {
      const plan = planBooking(requests[i], selected, offer, i, false);
      if (plan) lookup(JSON.stringify(plan.request)).catch(() => {});
    });
    findWholeTrip(together, chosen, searchFlights)
      .then(async (trip) =>
        trip && soldTogether((await lookup(JSON.stringify(trip.request))).options) ? trip : null)
      .catch(() => null)
      .then((trip) => {
        running.current.delete(tripKey);
        setTrips((previous) => ({ ...previous, [tripKey]: trip }));
      });
  }, [tripKey, trips, lookup]);
  const whole = !tripKey ? undefined : tripKey in trips ? trips[tripKey] : 'pending';
  return (
    <Quotes.Provider value={{ lookup, ready, selected, results, requests, whole }}>
      {children}
    </Quotes.Provider>
  );
}

export const useWholeTrip = () => useContext(Quotes)?.whole;

/** The whole trip replaces the one-way quotes of the chosen flights only. */
const wholeRequest = (whole?: WholeState) =>
  whole && whole !== 'pending' ? whole.request : undefined;

export function useBookingQuotes(offer: FlightOffer, allowPreview = false, cachedOnly = false) {
  const source = useContext(Quotes);
  const lookup = source?.lookup;
  const index = source?.results.findIndex((r) => r.data?.offers.includes(offer)) ?? -1;
  const waiting = source?.whole === 'pending' && source.selected[index] === offer;
  const plan =
    source && index >= 0 && !waiting
      ? planBooking(source.requests[index], source.selected, offer, index, allowPreview,
          wholeRequest(source.whole))
      : undefined;
  const key = plan && JSON.stringify(plan.request);
  const quotes = key ? source?.ready.get(key) : undefined;
  const [failure, setFailure] = useState<{ key: string; message: string }>();
  useEffect(() => {
    if (!key || !lookup || cachedOnly || quotes) return;
    let cancelled = false;
    setFailure(undefined);
    lookup(key).catch((err) => {
      if (!cancelled)
        setFailure({ key, message: err instanceof Error ? err.message : '無法取得比價資料' });
    });
    return () => {
      cancelled = true;
    };
  }, [key, lookup, cachedOnly, quotes]);
  const error = !quotes && failure?.key === key ? failure?.message : undefined;
  return {
    guides:
      plan?.request.tripType === 'multi_city'
        ? {
            multi: source?.requests.map(
              (_, i) => (i === index ? offer : source.selected[i])?.baggageGuide,
            ),
          }
        : plan?.request.tripType === 'round_trip'
          ? {
              departing: (index === 0 ? offer : source?.selected[0])?.baggageGuide,
              returning: (index === 1 ? offer : source?.selected[1])?.baggageGuide,
            }
          : { departing: offer.baggageGuide },
    preview: plan?.preview,
    oneWay: plan?.request.tripType === 'one_way',
    direction: plan?.direction,
    leg: plan?.request.tripType === 'one_way' ? 0 : Math.max(index, 0),
    quotes,
    error,
    loading: !cachedOnly && (waiting || Boolean(key && lookup && !quotes && !error)),
  };
}

// Read completed quotes for the current selection or an open alternative, without repricing.
export function useMarketingFlights(offers: FlightOffer[]) {
  const source = useContext(Quotes);
  const byRoute: Record<string, string[]> = {};
  if (!source?.ready.size) return byRoute;
  for (const offer of new Set(offers)) {
    const i = source.results.findIndex((r) => r.data?.offers.includes(offer));
    if (i < 0) continue;
    const plan = planBooking(source.requests[i], source.selected, offer, i, true,
      wholeRequest(source.whole));
    if (!plan) continue;
    const quote = source.ready.get(JSON.stringify(plan.request));
    if (!quote) continue;
    const itinerary =
      plan.request.tripType === 'one_way'
        ? [offer]
        : source.requests.map((_, index) => (index === i ? offer : source.selected[index]));
    const hints = marketingFlights(itinerary, quote.options);
    for (const s of offer.segments) {
      const id = routeKey(s);
      const partners = hints.get(id);
      if (partners) byRoute[id] = [...partners].slice(0, 8);
    }
  }
  return byRoute;
}
