import { marketingFlights } from '../utils/marketingFlights';
import { routeKey } from '../utils/operations';
import { planBooking } from '../utils/bookingPlan';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fetchBookingOptions } from '../api/client';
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
};
const Quotes = createContext<QuoteSource | null>(null);

export function BookingQuotes({
  requests,
  results,
  selected,
  children,
}: {
  requests: FlightSearchRequest[];
  selected: (FlightOffer | undefined)[];
  results: { data?: FlightSearchResponse }[];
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
  return (
    <Quotes.Provider value={{ lookup, ready, selected, results, requests }}>
      {children}
    </Quotes.Provider>
  );
}

export function useBookingQuotes(offer: FlightOffer, allowPreview = false, cachedOnly = false) {
  const source = useContext(Quotes);
  const lookup = source?.lookup;
  const index = source?.results.findIndex((r) => r.data?.offers.includes(offer)) ?? -1;
  const plan =
    source && index >= 0
      ? planBooking(source.requests[index], source.selected, offer, index, allowPreview)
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
    quotes,
    error,
    loading: Boolean(!cachedOnly && key && lookup && !quotes && !error),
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
    const plan = planBooking(source.requests[i], source.selected, offer, i, true);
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
