import type { BookingOption, FlightOffer, FlightSegment } from '../types/flight';
import { normalizeFlight, routeKey } from './operations';

// Only pair numbers by position when the ticket covers exactly these flights.
// A different marketed number is a search hint, not proof of a codeshare.
export function marketingFlights(itinerary: (FlightOffer | undefined)[], options: BookingOption[]) {
  const result = new Map<string, Set<string>>();
  function add(segments?: FlightSegment[], numbers?: string[]) {
    if (!segments || !numbers || segments.length !== numbers.length) return;
    segments.forEach((s, i) => {
      const value = normalizeFlight(numbers[i]);
      if (
        !value ||
        !/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(value) ||
        value === normalizeFlight(s.flightNumber)
      )
        return;
      const id = routeKey(s);
      if (!result.has(id)) result.set(id, new Set());
      result.get(id)!.add(value);
    });
  }
  const all = itinerary.every(Boolean) ? itinerary.flatMap((o) => o!.segments) : undefined;
  for (const option of options) {
    if (!option.tickets) add(all, option.marketedAs);
    else if (itinerary.length === 2) {
      add(itinerary[0]?.segments, option.tickets.departing?.marketedAs);
      add(itinerary[1]?.segments, option.tickets.returning?.marketedAs);
    }
  }
  return result;
}
