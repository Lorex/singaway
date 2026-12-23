import type {
  BookingRequest,
  FlightOffer,
  FlightSearchRequest,
  PinnedSegment,
} from '../types/flight';
import { flownRoute, isWide } from './flightPlan';
import { extractDate } from './format';

function pin(offer?: FlightOffer): PinnedSegment[] | undefined {
  if (!offer?.segments.length) return;
  const segments = offer.segments.map((s) => ({
    flight_number: s.flightNumber.replace(/\s/g, '').toUpperCase(),
    departure_id: s.originCode,
    arrival_id: s.destinationCode,
    date: extractDate(s.departureTime),
  }));
  if (
    segments.every(
      (s, i) =>
        /^[A-Z0-9]{2}\d{1,4}$/.test(s.flight_number) &&
        /^[A-Z]{3}$/.test(s.departure_id) &&
        /^[A-Z]{3}$/.test(s.arrival_id) &&
        s.departure_id !== s.arrival_id &&
        s.date &&
        (!i || (segments[i - 1].arrival_id === s.departure_id && segments[i - 1].date <= s.date)),
    )
  )
    return segments;
}

export function planBooking(
  base: FlightSearchRequest,
  selected: (FlightOffer | undefined)[],
  offer: FlightOffer,
  index: number,
  allowPreview: boolean,
  /** Quote of both chosen one-way flights together. */
  whole?: BookingRequest,
):
  | { request: BookingRequest; direction?: 'departing' | 'returning'; preview?: boolean }
  | undefined {
  if (whole && selected[index] === offer)
    return { request: whole, direction: index ? 'returning' : 'departing' };
  const direction =
    base.tripType === 'multi_city'
      ? base.legs?.length === 2
        ? index === 0
          ? 'departing'
          : 'returning'
        : undefined
      : base.tripType === 'round_trip' && index === 1
        ? 'returning'
        : 'departing';
  const token =
    offer.bookingToken ||
    (base.tripType !== 'one_way' && selected[index] === offer && selected.at(-1)?.bookingToken);
  // Only the first leg can still be a search of a whole area, and this flight settles its airports.
  const route = isWide(base) ? flownRoute(offer) : {};
  if (token) return { request: { ...base, ...route, bookingToken: token }, direction };
  if (base.provider !== 'serpapi') return;
  const current = pin(offer);
  if (!current) return;
  const { adults, currency, provider, cabinClass } = base;
  const shared = { adults, currency, provider, cabinClass };
  if (base.tripType === 'round_trip') {
    const outbound = index === 0 ? current : pin(selected[0]);
    const inbound = index === 1 ? current : pin(selected[1]);
    if (
      outbound &&
      inbound &&
      outbound.at(-1)!.date <= inbound[0].date &&
      outbound.at(-1)!.arrival_id === inbound[0].departure_id &&
      inbound.at(-1)!.arrival_id === outbound[0].departure_id
    ) {
      return {
        direction,
        request: {
          ...shared,
          tripType: 'round_trip',
          origin: outbound[0].departure_id,
          destination: outbound.at(-1)!.arrival_id,
          outboundDate: outbound[0].date,
          returnDate: inbound[0].date,
          selectedFlights: { outbound, return: inbound },
        },
      };
    }
  }
  const preview = base.tripType !== 'one_way';
  if (preview && !allowPreview) return;
  return {
    direction: 'departing',
    preview,
    request: {
      ...shared,
      tripType: 'one_way',
      origin: current[0].departure_id,
      destination: current.at(-1)!.arrival_id,
      outboundDate: current[0].date,
      selectedFlights: { outbound: current },
    },
  };
}
