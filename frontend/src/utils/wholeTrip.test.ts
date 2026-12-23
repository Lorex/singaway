import assert from 'node:assert/strict';
import { it } from 'node:test';
import { planBooking } from './bookingPlan';
import { findWholeTrip, soldTogether } from './wholeTrip';
import type { BookingOption, FlightOffer, FlightSearchRequest, FlightSearchResponse } from '../types/flight';

const offer = (flightNumber: string, originCode: string, destinationCode: string, date: string, more = {}) => ({
  id: flightNumber + JSON.stringify(more), price: 100, airlines: [], ...more,
  segments: [{ flightNumber, originCode, destinationCode, departureTime: date + ' 09:00', arrivalTime: date + ' 12:00' }],
}) as unknown as FlightOffer;
const chosen = [offer('AK 170', 'KHH', 'KIX', '2026-12-25'), offer('IT 215', 'OKJ', 'TPE', '2026-12-27')];
const trip: FlightSearchRequest = {
  provider: 'serpapi', tripType: 'multi_city', cabinClass: 'economy', currency: 'TWD', adults: 2,
  legs: [
    { origin: 'KHH', destination: 'KIX', date: '2026-12-25' },
    { origin: 'OKJ', destination: 'TPE', date: '2026-12-27' },
  ],
};
const answers = (...lists: FlightOffer[][]) => {
  const asked: FlightSearchRequest[] = [];
  return { asked, search: async (request: FlightSearchRequest) => {
    asked.push(request);
    return { offers: lists[asked.length - 1] } as FlightSearchResponse;
  } };
};
const out = offer('AK 170', 'KHH', 'KIX', '2026-12-25', { departureToken: 'next', price: 28698 });
const back = offer('IT 215', 'OKJ', 'TPE', '2026-12-27', { bookingToken: 'book', price: 28698 });
const other = offer('MM 28', 'KHH', 'KIX', '2026-12-25', { departureToken: 'wrong', price: 1 });

it('follows the chosen flights through a search of the whole trip', async () => {
  const { asked, search } = answers([other, out], [back]);
  const whole = await findWholeTrip([trip, trip], chosen, search);
  assert.deepEqual(asked.map((r) => [r.legIndex, r.departureToken]), [[0, undefined], [1, 'next']]);
  assert.equal(whole?.price, 28698);
  assert.equal(whole?.request.bookingToken, 'book');
  assert.equal(whole?.request.tripType, 'multi_city');
  assert.equal(whole?.request.departureToken, undefined);
});

it('offers the whole trip only when a single purchase is the cheapest', () => {
  const options = (...separate: boolean[]) =>
    separate.map((separateTickets) => ({ separateTickets }) as BookingOption);
  assert.equal(soldTogether(options(false, true)), true);
  assert.equal(soldTogether(options(true, false)), false);
  assert.equal(soldTogether(options(true)), false);
  assert.equal(soldTogether([]), false);
});

it('gives up instead of quoting another flight', async () => {
  const first = answers([other]);
  assert.equal(await findWholeTrip([trip, trip], chosen, first.search), undefined);
  assert.equal(first.asked.length, 1);
  assert.equal(await findWholeTrip([trip, trip], chosen, answers([out], []).search), undefined);
  assert.equal(await findWholeTrip([trip, trip], chosen, answers([out], [{ ...back, bookingToken: null }]).search), undefined);
});

it('books both chosen legs with the whole trip, each in its own direction', () => {
  const oneWay: FlightSearchRequest = { ...trip, tripType: 'one_way', legs: undefined, origin: 'KHH', destination: 'KIX', outboundDate: '2026-12-25' };
  const request = { ...trip, bookingToken: 'book' };
  assert.deepEqual(chosen.map((o, i) => planBooking(oneWay, chosen, o, i, false, request)), [
    { request, direction: 'departing' }, { request, direction: 'returning' },
  ]);
  // Flights that are only looked at keep their own quote.
  const plan = planBooking(oneWay, chosen, { ...other, bookingToken: 'own' }, 0, true, request);
  assert.equal(plan?.request.bookingToken, 'own');
});
