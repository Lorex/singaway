import type {
  CabinClass,
  FlightOffer,
  FlightSearchRequest,
  MultiCityLeg,
  ProviderId,
} from '../types/flight';
import type { SearchFormValues } from '../components/SearchForm';

export function mixedCabins(values: SearchFormValues) {
  return (
    values.tripType === 'round_trip' &&
    !!values.returnCabinClass &&
    values.returnCabinClass !== values.cabinClass
  );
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
  const base: FlightSearchRequest = {
    ...shared,
    tripType,
    ...(tripType === 'multi_city'
      ? { legs }
      : {
          origin,
          destination,
          outboundDate,
          returnDate: tripType === 'round_trip' ? returnDate : undefined,
        }),
  };
  // One travel_class per search. Mixed cabins require independent tickets and tokens.
  const split = mixedCabins(values);
  const requests: FlightSearchRequest[] = legs.map((leg, i) =>
    split
      ? {
          ...shared,
          tripType: 'one_way',
          origin: leg.origin,
          destination: leg.destination,
          outboundDate: leg.date,
          cabinClass: i === 1 ? values.returnCabinClass! : cabinClass,
        }
      : base,
  );
  return { legs, requests, split };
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
