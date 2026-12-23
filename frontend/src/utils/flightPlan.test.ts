import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { SearchFormValues } from '../components/SearchForm';
import { averageFare, changeCabin, planSearch, ticketTotal } from './flightPlan';

const trip: SearchFormValues = {
  tripType: 'round_trip',
  origin: 'TPE',
  destination: 'FUK',
  outboundDate: '2027-01-01',
  returnDate: '2027-01-05',
  multiLegs: [],
  adults: 3,
  cabinClass: 'economy',
  currency: 'TWD',
  direct: false,
};

it('keeps the other cabin and issues two independent searches for mixed cabins', () => {
  const outbound = changeCabin(trip, 'business', 0);
  assert.equal(outbound.returnCabinClass, 'economy');
  const mixed = changeCabin(outbound, 'premium_economy', 1);
  const { split, requests } = planSearch(mixed, 'mock');
  assert.equal(split, true);
  const common = { tripType: 'one_way', provider: 'mock', adults: 3, currency: 'TWD' };
  assert.deepEqual(requests, [
    {
      ...common,
      origin: 'TPE',
      destination: 'FUK',
      outboundDate: '2027-01-01',
      cabinClass: 'business',
    },
    {
      ...common,
      origin: 'FUK',
      destination: 'TPE',
      outboundDate: '2027-01-05',
      cabinClass: 'premium_economy',
    },
  ]);
});

it('restores one round-trip fare when the cabins match or the global cabin changes', () => {
  const mixed = changeCabin(trip, 'business', 1);
  for (const same of [changeCabin(mixed, 'business', 0), changeCabin(mixed, 'first')]) {
    assert.equal(same.returnCabinClass, undefined);
    const { split, requests } = planSearch(same, 'serpapi');
    assert.equal(split, false);
    assert.equal(requests[0].tripType, 'round_trip');
    assert.equal(requests[0].returnDate, trip.returnDate);
    assert.deepEqual(requests[0], requests[1]);
  }
});

it('only splits round trips', () => {
  const mixed = changeCabin(trip, 'business', 1);
  const { legs } = planSearch(mixed, 'mock');
  const multi = planSearch({ ...mixed, tripType: 'multi_city', multiLegs: legs }, 'mock');
  assert.equal(multi.split, false);
  assert.deepEqual(multi.requests[0].legs, legs);
  const single = planSearch({ ...mixed, tripType: 'one_way' }, 'mock');
  assert.equal(single.requests.length, 1);
  assert.equal(single.split, false);
});

it('averages the group quote without rounding the total or adding passengers twice', () => {
  const fare = (price: number | null, currency = 'TWD') => ({ price, currency });
  const total = ticketTotal([fare(10000), fare(14000)]);
  assert.equal(total, 24000);
  assert.equal(averageFare(total, 3), 8000);
  assert.equal(averageFare(10000, 3), 10000 / 3);
  assert.equal(averageFare(null, 3), null);
  assert.equal(averageFare(10000, 1), null);
  assert.equal(averageFare(0, 2), 0);
  assert.equal(ticketTotal([fare(0), fare(100)]), 100);
  assert.equal(ticketTotal([fare(null), fare(100)]), null);
  assert.equal(ticketTotal([fare(100, 'USD'), fare(100)]), null);
  assert.equal(ticketTotal([]), null);
});
