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
  const lookup = useMemo(() => {
    const cache = new Map<string, Promise<BookingOptionsResponse>>();
    return (key: string) => {
      let pending = cache.get(key);
      if (!pending) {
        pending = fetchBookingOptions(JSON.parse(key)).catch((error) => {
          cache.delete(key);
          throw error;
        });
        cache.set(key, pending);
      }
      return pending;
    };
  }, []);
  return (
    <Quotes.Provider value={{ lookup, selected, results, requests }}>{children}</Quotes.Provider>
  );
}

export function useBookingQuotes(offer: FlightOffer, allowPreview = false) {
  const source = useContext(Quotes);
  const lookup = source?.lookup;
  const index = source?.results.findIndex((r) => r.data?.offers.includes(offer)) ?? -1;
  const plan =
    source && index >= 0
      ? planBooking(source.requests[index], source.selected, offer, index, allowPreview)
      : undefined;
  const key = plan && JSON.stringify(plan.request);
  const [result, setResult] = useState<{
    key: string;
    quotes?: BookingOptionsResponse;
    error?: string;
  }>();
  useEffect(() => {
    if (!key || !lookup) return;
    let cancelled = false;
    lookup(key).then(
      (quotes) => {
        if (!cancelled) setResult({ key, quotes });
      },
      (err) => {
        if (!cancelled)
          setResult({ key, error: err instanceof Error ? err.message : '無法取得比價資料' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, lookup]);
  const current = key && result?.key === key ? result : undefined;
  return {
    preview: plan?.preview,
    oneWay: plan?.request.tripType === 'one_way',
    direction: plan?.direction,
    quotes: current?.quotes,
    error: current?.error,
    loading: Boolean(key && lookup && !current),
  };
}
