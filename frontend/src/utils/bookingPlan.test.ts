import assert from 'node:assert/strict';
import { it } from 'node:test';
import { planBooking } from './bookingPlan';
import type { FlightOffer, FlightSearchRequest } from '../types/flight';

const request: FlightSearchRequest = {
  provider: 'serpapi',
  tripType: 'round_trip',
  cabinClass: 'economy',
  currency: 'TWD',
  adults: 2,
  origin: 'TPE',
  destination: 'NRT',
  outboundDate: '2027-01-06',
  returnDate: '2027-01-11',
};
function flight(number: string, originCode: string, destinationCode: string, date: string) {
  return { flightNumber: number, originCode, destinationCode, departureTime: date + ' 08:00' };
}
const original = { segments: [flight('GK 14', 'TPE', 'NRT', '2027-01-06')] } as FlightOffer;
const other = {
  segments: [
    flight('GK 54', 'TPE', 'KIX', '2027-01-06'),
    flight('GK 230', 'KIX', 'NRT', '2027-01-07'),
  ],
} as FlightOffer;
const inbound = {
  bookingToken: 'final',
  segments: [flight('IT 203', 'NRT', 'TPE', '2027-01-11')],
} as FlightOffer;
const selected = [original, inbound];

it('pins the open outbound with the actual return and respects the second departure date', () => {
  const plan = planBooking(request, selected, other, 0, true)!;
  assert.equal(plan.direction, 'departing');
  assert.equal(plan.request.bookingToken, undefined);
  assert.equal(plan.request.selectedFlights!.outbound[1].date, '2027-01-07');
  assert.equal(plan.request.selectedFlights!.outbound[1].flight_number, 'GK230');
  assert.equal(plan.request.selectedFlights!.return![0].flight_number, 'IT203');
  assert.equal(plan.request.adults, 2);
});
it('uses a one-way preview only in details, never as a quote for the full itinerary', () => {
  const plan = planBooking(request, [], original, 0, true)!;
  assert.equal(plan.preview, true);
  assert.equal(plan.request.tripType, 'one_way');
  assert.equal(plan.request.returnDate, undefined);
  assert.equal(planBooking(request, [], original, 0, false), undefined);
  assert.equal(
    planBooking(
      request,
      [],
      { ...other, segments: [other.segments[1], other.segments[0]] },
      0,
      true,
    ),
    undefined,
  );
});
it('shares the final token with selected flights, keeping alternative returns and mixed cabins independent', () => {
  assert.equal(planBooking(request, selected, original, 0, true)?.request.bookingToken, 'final');
  const alt = { ...inbound, bookingToken: 'preview' };
  const plan = planBooking(request, selected, alt, 1, true)!;
  assert.equal(plan.request.bookingToken, 'preview');
  assert.equal(plan.direction, 'returning');
  const split = planBooking(
    { ...request, tripType: 'one_way', cabinClass: 'business' },
    selected,
    alt,
    1,
    true,
  )!;
  assert.equal(split.direction, 'departing');
  assert.equal(split.request.cabinClass, 'business');
});
