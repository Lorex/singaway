import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { FlightOffer, FlightSearchRequest } from '../types/flight';
import { compareAirports, describeRoutes, routeComparison, type LegFilter } from './airportComparison';
import { flightIdentity, serviceIdentity } from './flightPlan';

function flight(origin: string, destination: string, price: number | null, date = '2027-01-11') {
  return {
    price, currency: 'TWD', stops: 0, airlines: ['A'],
    segments: [{
      originCode: origin, destinationCode: destination,
      flightNumber: 'CI 100', departureTime: date + ' 08:00',
    }],
  } as FlightOffer;
}

const filter: LegFilter = {
  slot: 'all', airline: '', carriers: 'any', stops: 'all', limit: { min: null, max: null },
};
const request: FlightSearchRequest = {
  adults: 2, tripType: 'one_way', currency: 'TWD', provider: 'mock',
  cabinClass: 'economy', outboundDate: '2027-01-06',
};
const cheapest = flight('TPE', 'NRT', 4000, '2027-01-06');
const regular = flight('NRT', 'TPE', 3500);
const alternate = flight('KIX', 'TPE', 3000);
const out = {
  request, filter, selected: { ...cheapest, price: 8000 },
  offers: [cheapest, { ...cheapest, price: 8000 }],
};
const back = {
  request: { ...request, outboundDate: '2027-01-11' }, filter,
  selected: { ...alternate, price: 5000 },
  offers: [regular, alternate, flight('FUK', 'TPE', 1000), flight('KIX', 'KHH', 100)],
};

it('compares group minima for the selected airports even when both selections cost more', () => {
  const result = compareAirports(out, back)!;
  assert.equal(result.round, 7500);
  assert.equal(result.open, 7000);
  assert.deepEqual(result.other, { origin: 'KIX', destination: 'TPE' });
});

it('accepts separate cabin classes with the same party and refuses mixed party sizes or currencies', () => {
  const business = { ...back.request, cabinClass: 'business' as const };
  assert.equal(compareAirports(out, { ...back, request: business })?.open, 7000);
  assert.equal(compareAirports(out, { ...back, request: { ...business, adults: 1 } }), null);
  assert.equal(compareAirports(out, { ...back, request: { ...business, currency: 'USD' } }), null);
});

it('does not estimate a missing side or a missing fare, even when a selection has a price', () => {
  assert.equal(compareAirports({ ...out, offers: undefined }, back)?.round, null);
  assert.equal(compareAirports(out, { ...back, offers: [] })?.round, null);
  for (const item of [{ ...regular, price: null }, { ...regular, currency: 'JPY' },
    flight('NRT', 'TPE', 1500, '2027-02-11')]) {
    const result = compareAirports(out, { ...back, offers: [item, alternate] })!;
    assert.equal(result.round, null);
    assert.equal(result.open, 7000);
  }
});

it('applies the same time, stop, airline and budget filters to each candidate', () => {
  for (const extra of [
    { slot: '08:30-12:00' as const }, { airline: 'B' },
    { carriers: 'low' as const },
    { limit: { min: null, max: 2000 } },
  ]) {
    assert.equal(compareAirports(out, { ...back, filter: { ...filter, ...extra } })?.open, null);
  }
  assert.equal(compareAirports(out, { ...back, filter: { ...filter, stops: 'direct' },
    offers: [regular, { ...alternate, stops: 1 }] })?.open, null);
  assert.equal(compareAirports({ ...out, filter: { ...filter, slot: 'evening' } }, back)?.open, null);
});

it('chooses an alternative at the foreign end only, in both directions', () => {
  assert.equal(compareAirports(out, { ...back, selected: regular })?.open, 5000);
  const inbound = flight('NRT', 'TPE', 2000, '2027-01-06');
  const home = flight('TPE', 'NRT', 2500);
  const comparison = compareAirports(
    { ...out, offers: [inbound], selected: inbound },
    { ...back, offers: [home, flight('TPE', 'KIX', 3200), flight('KHH', 'KIX', 200)], selected: home },
  );
  assert.equal(comparison?.round, 4500);
  assert.equal(comparison?.open, 5200);
  assert.equal(comparison?.other?.destination, 'KIX');
});

it('matches repriced flights by every flight number, local date and airport', () => {
  const segment = cheapest.segments[0];
  const key = (patch: Partial<typeof segment>) => serviceIdentity({
    ...cheapest, segments: [segment, { ...regular.segments[0], ...patch }],
  });
  assert.equal(key({}), key({ flightNumber: 'ci100', departureTime: '2027-01-11 08:30' }));
  for (const change of [{ flightNumber: 'CI 200' }, { destinationCode: 'KHH' },
    { originCode: 'KIX' }, { departureTime: '2027-01-12 08:00' }]) {
    assert.notEqual(key({}), key(change));
  }
  assert.equal(key({ flightNumber: '' }), undefined);
});

it('compares from the same departure airport when both ends are in Japan', () => {
  const there = flight('NRT', 'KIX', 3000, '2027-01-06');
  const home = flight('KIX', 'NRT', 3500);
  const comparison = compareAirports(
    { ...out, offers: [there], selected: there },
    { ...back, offers: [home, flight('CTS', 'NRT', 2900), flight('KIX', 'FUK', 300)], selected: home },
  );
  assert.equal(comparison?.round, 6500);
  assert.equal(comparison?.open, 5900);
  assert.deepEqual(comparison?.other, { origin: 'CTS', destination: 'NRT' });
});

it('names the trip by its real airports', () => {
  const there = { origin: 'TPE', destination: 'KIX' };
  const name = (origin: string, destination: string) => describeRoutes(there, { origin, destination });
  assert.deepEqual(name('OKJ', 'TPE'), { regular: '桃園 → 大阪關西 同點來回', alternate: '大阪關西進、岡山出' });
  assert.equal(name('KIX', 'KHH').alternate, '桃園 → 大阪關西 → 高雄');
  assert.equal(name('OKJ', 'KHH').alternate, '大阪關西進、岡山出，回高雄');
});

it('compares the chosen total with the cheapest fare of the other route', () => {
  const chosen = (selected: FlightOffer, total: number | null) =>
    routeComparison(compareAirports(out, { ...back, selected }), total);
  const cheap = chosen(alternate, 7000)!;
  assert.deepEqual([cheap.dearer, cheap.gap, cheap.against], [false, 500, '比同點來回']);
  // A dear flight on the cheaper route still costs more than the other route.
  const dear = chosen(alternate, 13000)!;
  assert.deepEqual([dear.dearer, dear.gap, dear.against], [true, 5500, '比同點來回']);
  assert.deepEqual([dear.selected.price, dear.alternative.price], [13000, 7500]);
  // A return from the same airport is compared with the cheapest other airport.
  const same = chosen(regular, 7500)!;
  assert.deepEqual([same.dearer, same.gap, same.against], [true, 2500, '比東京成田進、福岡出']);
  assert.equal(chosen(regular, 4800)?.dearer, false);
  assert.equal(chosen(alternate, 7500), null);
  assert.equal(chosen(alternate, null), null);
});

it('names changes to either or both endpoints and omits missing comparisons', () => {
  const compare = (origin: string, total: number, offers = [regular]) => {
    const selected = flight(origin, 'KHH', 2700);
    return routeComparison(compareAirports(out, { ...back, selected, offers }), total);
  };
  assert.equal(compare('NRT', 6700)?.selected.name, '桃園 → 東京成田 → 高雄');
  assert.equal(compare('KIX', 6700)?.selected.name, '東京成田進、大阪關西出，回高雄');
  assert.equal(compare('KIX', 6700, []), null);
});
