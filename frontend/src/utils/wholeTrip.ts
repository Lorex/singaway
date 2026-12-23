import type { BookingOption, BookingRequest, FlightOffer, FlightSearchRequest, FlightSearchResponse } from '../types/flight';
import { flightIdentity } from './flightPlan';

export interface WholeTrip {
  request: BookingRequest;
  price: number | null;
}

/** Worth showing only when one purchase is the cheapest. Options come sorted by price. */
export const soldTogether = (options: BookingOption[]) =>
  !!options.length && !options[0].separateTickets;

/**
 * Find flights that were chosen one way at a time in a search of the whole trip.
 * `requests` holds one search per leg of that trip. Without a match the legs are booked separately.
 */
export async function findWholeTrip(
  requests: FlightSearchRequest[],
  chosen: FlightOffer[],
  search: (request: FlightSearchRequest) => Promise<FlightSearchResponse>,
): Promise<WholeTrip | undefined> {
  let previous: FlightOffer | undefined;
  for (const [legIndex, request] of requests.entries()) {
    if (legIndex && !previous?.departureToken) return;
    const { offers } = await search({
      ...request, legIndex, departureToken: previous?.departureToken ?? undefined,
    });
    const identity = flightIdentity(chosen[legIndex]);
    previous = offers.find((offer) => flightIdentity(offer) === identity);
  }
  if (!previous?.bookingToken) return;
  return {
    request: { ...requests[0], bookingToken: previous.bookingToken },
    price: previous.price,
  };
}
