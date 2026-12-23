import type {
  CabinClass,
  FlightOffer,
  FlightSearchRequest,
  MultiCityLeg,
  ProviderId,
} from '../types/flight';
import type { SearchFormValues } from '../components/SearchForm';
import { airportsPerSearch, busy, overlaps, sharesAirport, splitOverlap } from './overlap';
import { countryOf, isArea, placeCodes, routeCodes } from './places';

export { airportsPerSearch } from './overlap';

export function mixedCabins(values: SearchFormValues) {
  return (
    values.tripType === 'round_trip' &&
    !!values.returnCabinClass &&
    values.returnCabinClass !== values.cabinClass
  );
}

export function hasOpenJaw({ tripType, origin, destination }: SearchFormValues) {
  if (tripType !== 'round_trip') return false;
  const from = placeCodes(origin);
  const to = placeCodes(destination);
  return [from, to].some((codes) => codes.length > 1 && countryOf(codes[0]) !== 'TW') ||
    ((from.length > 1 || to.length > 1) && sharesAirport({ origin: from.join(), destination: to.join() }));
}

export function planSearch(values: SearchFormValues, provider: ProviderId) {
  const {
    tripType,
    origin,
    destination,
    outboundDate,
    returnDate,
    multiLegs,
    adults,
    cabinClass,
    currency,
  } = values;
  const legs: MultiCityLeg[] =
    tripType === 'multi_city'
      ? multiLegs
      : [
          { origin, destination, date: outboundDate },
          ...(tripType === 'round_trip'
            ? [{ origin: destination, destination: origin, date: returnDate }]
            : []),
        ];
  const shared = { adults, currency, provider, cabinClass };
  // An area is sent as a list of airports.
  const ends = (from: string, to: string) => {
    const codes = isArea(from) || isArea(to) ? routeCodes(from, to) : undefined;
    return codes
      ? { origin: codes.from.join(), destination: codes.to.join() }
      : { origin: from, destination: to };
  };
  const base: FlightSearchRequest = {
    ...shared,
    tripType,
    ...(tripType === 'multi_city'
      ? { legs }
      : {
          ...ends(origin, destination),
          outboundDate,
          returnDate: tripType === 'round_trip' ? returnDate : undefined,
        }),
  };
  // Both ways are searched on their own, so that any two airports can be combined.
  const openJaw = !values.sameAirport && hasOpenJaw(values);
  // One travel_class per search. Mixed cabins require independent tickets and tokens.
  const split = openJaw || mixedCabins(values);
  const requests: FlightSearchRequest[] = legs.map((leg, i) =>
    split
      ? {
          ...shared,
          tripType: 'one_way',
          ...ends(leg.origin, leg.destination),
          outboundDate: leg.date,
          cabinClass: (i === 1 && values.returnCabinClass) || cabinClass,
        }
      : base,
  );
  return { legs, requests, split, openJaw };
}

/** A combined search can still return separate tickets. */
export function asOneTicket(
  values: SearchFormValues,
  [out, back]: (FlightOffer | undefined)[],
): SearchFormValues | undefined {
  if (!out || !back || mixedCabins(values)) return;
  const [there, home] = [flownRoute(out), flownRoute(back)];
  if (there.origin === home.destination && there.destination === home.origin)
    return { ...values, ...there };
  return {
    ...values,
    tripType: 'multi_city',
    multiLegs: [
      { ...there, date: values.outboundDate },
      { ...home, date: values.returnDate },
    ],
  };
}


/** Whether either end is a list of airports. */
export function isWide({ origin, destination }: FlightSearchRequest) {
  return !!origin?.includes(',') || !!destination?.includes(',');
}

/** An answer holds 300 flights. Beyond about this many routes, cheap flights are left out. */
const routesPerSearch = 40;

const chunks = (codes: string[], size: number) =>
  Array.from({ length: Math.ceil(codes.length / size) }, (_, i) =>
    codes.slice(i * size, (i + 1) * size),
  );

/** The end with more airports, which is searched in parts. */
export const longerEnd = ({ origin = '', destination = '' }: FlightSearchRequest) =>
  origin.split(',').length > destination.split(',').length ? 'origin' : 'destination';

/** The searches that together cover every airport at both ends, the busiest airports first. */
export function splitSearch(request: FlightSearchRequest): FlightSearchRequest[] {
  if (request.origin && request.destination && overlaps(request)) return splitOverlap(request);
  if (!isWide(request)) return [request];
  const end = longerEnd(request);
  const other = end === 'origin' ? 'destination' : 'origin';
  const [codes, others] = [request[end]!.split(','), request[other]!.split(',')];
  if (codes.length <= airportsPerSearch && codes.length * others.length <= routesPerSearch)
    return [request];
  // Busy airports fill an answer by themselves, so fewer of them go together.
  const groups = [
    ...chunks(codes.filter((c) => busy.has(c)), airportsPerSearch / 2),
    ...chunks(codes.filter((c) => !busy.has(c)), airportsPerSearch),
  ];
  return groups.flatMap((group) =>
    chunks(others, airportsPerSearch).map((rest) => ({
      ...request,
      [end]: group.join(),
      [other]: rest.join(),
    })),
  );
}

/** The airports that a chosen flight really uses. The way back and the booking start from these. */
export function flownRoute(offer: FlightOffer) {
  return {
    origin: offer.segments[0]?.originCode ?? '',
    destination: offer.segments.at(-1)?.destinationCode ?? '',
  };
}

export function changeCabin(
  values: SearchFormValues,
  cabin: CabinClass,
  leg?: number,
): SearchFormValues {
  const outbound = leg === 1 ? values.cabinClass : cabin;
  const inbound = leg === 0 ? (values.returnCabinClass ?? values.cabinClass) : cabin;
  return {
    ...values,
    cabinClass: outbound,
    returnCabinClass: inbound === outbound ? undefined : inbound,
  };
}

// Provider IDs, order, prices and booking tokens may all change after repricing.
export function flightIdentity(offer: FlightOffer) {
  return JSON.stringify(
    offer.segments.map((s) => [
      s.flightNumber || s.airline,
      s.originCode,
      s.destinationCode,
      s.departureTime,
      s.arrivalTime,
    ]),
  );
}

export function averageFare(total: number | null, adults: number) {
  return total === null || adults <= 1 ? null : total / adults;
}

export function ticketTotal(offers: Pick<FlightOffer, 'currency' | 'price'>[]) {
  if (!offers.length) return null;
  if (offers.some((o) => o.price === null || o.currency !== offers[0].currency)) return null;
  return offers.reduce((sum, o) => sum + o.price!, 0);
}

// Repricing may adjust the times or tokens. Match every connection by local service date.
export function serviceIdentity(offer: FlightOffer) {
  if (!offer.segments.length || offer.segments.some((s) => !s.flightNumber?.trim())) return;
  return JSON.stringify(offer.segments.map((s) => [
    s.flightNumber.replace(/\s/g, '').toUpperCase(),
    s.departureTime.slice(0, 10),
    s.originCode,
    s.destinationCode,
  ]));
}
