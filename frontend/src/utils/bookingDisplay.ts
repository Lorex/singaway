import type { BookingOption, BookingTicket, FlightSegment } from '../types/flight';
import { shortAirlineName } from './format';

type Carrier = Pick<FlightSegment, 'airline' | 'flightNumber' | 'airlineLogo'>;
const codeOf = (flight: string) => flight.trim().toUpperCase().match(/^([A-Z0-9]{2})\s*\d/)?.[1];

/** Resolve the seller, not necessarily the airline operating the first flight. */
export function seller(ticket: BookingTicket, segments: Carrier[]) {
  const { bookWith, logos, isAirline } = ticket;
  if (!isAirline) return { bookWith, logos };
  const names = new Set(segments.map((s) => shortAirlineName(s.airline)));
  const generic = bookWith === '航空公司官網';
  const logo = logos?.[0];
  const code = logo?.match(/\/([a-z0-9]{2})\.png(?:[?#]|$)/i)?.[1].toUpperCase();
  const match = segments.find((s) => {
    const name = s.airline.toLowerCase();
    return name === bookWith.toLowerCase() || name.endsWith(' ' + bookWith.toLowerCase());
  }) ?? segments.find((s) => (logo && s.airlineLogo === logo) ||
    (code && codeOf(s.flightNumber) === code)) ??
    (generic && names.size === 1 ? segments[0] : undefined);
  return {
    bookWith: shortAirlineName(match?.airline || bookWith),
    logos: logos?.length ? logos : match?.airlineLogo ? [match.airlineLogo] : undefined,
  };
}

/** Never reorder the cached options: the whole-trip decision reads the price-first response. */
export function bookingDisplay(options: BookingOption[], segments: Carrier[], whole: boolean) {
  const sorted = options.filter((o) => !whole || !o.separateTickets)
    .sort((a, b) => Number(b.isAirline) - Number(a.isAirline) ||
      (a.price ?? Infinity) - (b.price ?? Infinity));
  const minimum = Math.min(...sorted.map((o) => o.price ?? Infinity));
  return {
    options: sorted.map((o) => ({
      ...o, ...seller(o, segments),
      tickets: o.tickets?.map((t) => t && { ...t, ...seller(t, segments) }),
    })),
    minimum,
  };
}
