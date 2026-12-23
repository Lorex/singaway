import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import { areas, shortcuts } from '../data/areas';
import { regions } from '../data/regions';
import { visaFree } from '../data/visaFree';
import type { SearchFormValues } from '../components/SearchForm';
import type { FlightOffer, FlightSearchRequest, FlightSearchResponse } from '../types/flight';
import { addOffers, airportFares, mergeSearches } from './areaSearch';
import { planBooking } from './bookingPlan';
import { airportsPerSearch, asOneTicket, planSearch, splitSearch } from './flightPlan';
import { restoreSearch, switchTrip } from './journey';
import { areaDetail, findArea, placeCodes, placeName, routeCodes, searchAreas } from './places';
import { changeType } from './routeDraft';

const trip: SearchFormValues = {
  tripType: 'round_trip',
  origin: 'TPE',
  destination: '@JP',
  outboundDate: '2027-01-15',
  returnDate: '2027-01-20',
  multiLegs: [
    { origin: 'TPE', destination: 'NRT', date: '2027-01-15' },
    { origin: 'NRT', destination: 'TPE', date: '2027-01-20' },
  ],
  adults: 1,
  cabinClass: 'economy',
  currency: 'TWD',
  direct: false,
};
const offer = (origin: string, destination: string, price: number | null, more = {}) =>
  ({
    id: origin + destination + price,
    price,
    currency: 'TWD',
    segments: [
      { flightNumber: 'BR 1', originCode: origin, destinationCode: 'ICN', departureTime: '2027-01-15 08:00', arrivalTime: '2027-01-15 10:00' },
      { flightNumber: 'BR 2', originCode: 'ICN', destinationCode: destination, departureTime: '2027-01-15 11:00', arrivalTime: '2027-01-15 13:00' },
    ],
    ...more,
  }) as FlightOffer;
const answer = (...offers: FlightOffer[]) => ({
  at: new Date(),
  data: { meta: { starError: false }, offers, priceInsights: null } as unknown as FlightSearchResponse,
});

it('defines every area once, from known airports without repeats', () => {
  const rows: string[][] = JSON.parse(
    readFileSync(new URL('../../../backend/data/airports.json', import.meta.url), 'utf8'),
  );
  const known = new Set(rows.map(([code]) => code));
  assert.equal(new Set(areas.map((a) => a.id)).size, areas.length);
  assert.equal(new Set(areas.map((a) => a.name)).size, areas.length);
  for (const { name, codes } of areas) {
    assert.ok(codes.length > 1, name);
    assert.equal(new Set(codes).size, codes.length, name);
    assert.deepEqual(codes.filter((c) => !known.has(c)), [], name);
  }
  for (const { name } of regions)
    for (const id of shortcuts[name]) assert.ok(findArea(id), id);
});

it('finds countries, regions and cities by loose Chinese and English names', () => {
  const first = (text: string) => searchAreas(text)[0]?.name;
  for (const [text, name] of [
    ['日本', '日本'], ['Japan', '日本'], ['日本全部', '日本'], ['臺灣', '台灣'], ['關西地區', '關西'],
    ['kansai', '關西'], ['日本九州', '九州'], ['美西', '美國西岸'], ['東南亞國家', '東南亞'], ['Europe', '歐洲'],
    ['南韓', '韓國'], ['東京', '東京'], ['london', '倫敦'], ['紐約', '紐約'],
  ])
    assert.equal(first(text), name, text);
  assert.deepEqual(searchAreas('TPE'), []);
  assert.deepEqual(searchAreas(''), []);
  assert.deepEqual(searchAreas('J'), []);
});

it('lists every country of the official visa-free list once, under its continent', () => {
  // Counted from the list of the Bureau of Consular Affairs, 2026/12/17. Andorra, the Holy See, Monaco, San Marino
  // and Liechtenstein have no airport. Saba and St. Eustatius belong to one entry with Bonaire. Puerto Rico and the US
  // Virgin Islands, part of the entry for the United States, are listed on their own.
  assert.deepEqual(visaFree.map((v) => [v.name, v.countries.length]), [
    ['亞洲', 10], ['大洋洲', 15], ['美洲', 36], ['歐洲', 39], ['非洲', 4],
  ]);
  const all = visaFree.flatMap((v) => v.countries);
  assert.equal(new Set(all.map((c) => c.place)).size, all.length);
  assert.deepEqual(all.filter((c) => c.applies).map((c) => c.name), [
    '以色列', '紐西蘭', '美屬薩摩亞', '美國', '加拿大', '波多黎各', '美屬維京群島', '英國',
  ]);
  for (const { place } of all) assert.ok(/^[A-Z]{3}$/.test(place) || findArea(place), place);
  assert.equal(searchAreas('免簽國家').length, 5);
  assert.equal(searchAreas('歐洲免簽')[0].name, '歐洲免簽國');
});

it('names areas and airports, and lists the airports of small areas in full', () => {
  assert.equal(placeName('@JP'), '日本');
  assert.equal(placeName('KHH'), '高雄機場');
  assert.equal(areaDetail(findArea('@city-TYO')!), '東京成田、東京羽田');
  assert.match(areaDetail(findArea('@JP')!), / 等 \d+ 座機場$/);
});

it('keeps shared airports for the batch planner, rejects routes with no valid pair', () => {
  assert.deepEqual(routeCodes('@JP', '@JP')?.from, placeCodes('@JP'));
  assert.equal(routeCodes('TPE', 'TPE'), undefined);
  assert.ok(routeCodes('TPE', '@TW')!.to.includes('TPE'));
  const { from, to } = routeCodes('@JP', '@city-TYO')!;
  assert.deepEqual(to, ['NRT', 'HND']);
  assert.ok(from.includes('NRT') && from.includes('KIX'));
});

it('covers every pair of airports with searches of few enough at each end', () => {
  for (const [origin, destination] of [['TPE', '@JP'], ['@JP', 'TPE'], ['@TW', '@JP'], ['@TW', '@KR']]) {
    const [request] = planSearch({ ...trip, origin, destination }, 'serpapi').requests;
    const pairs = splitSearch(request).flatMap((part) => {
      const [from, to] = [part.origin!.split(','), part.destination!.split(',')];
      assert.ok(from.length <= airportsPerSearch && to.length <= airportsPerSearch);
      return from.flatMap((a) => to.map((b) => a + b));
    });
    assert.equal(new Set(pairs).size, pairs.length);
    const { from, to } = routeCodes(origin, destination)!;
    assert.equal(pairs.length, from.length * to.length);
  }
  // Busy airports go five at a time, the others ten.
  const [japan] = planSearch({ ...trip, origin: '@TW' }, 'serpapi').requests;
  const sizes = splitSearch(japan).map((part) => part.destination!.split(',').length);
  assert.ok(sizes[0] <= 5 && sizes.length <= 6, sizes.join());
  const [kansai] = planSearch({ ...trip, origin: '@TW', destination: '@kansai' }, 'serpapi').requests;
  assert.equal(splitSearch(kansai).length, 1);
  const single = planSearch({ ...trip, destination: 'NRT' }, 'serpapi').requests[0];
  assert.deepEqual(splitSearch(single), [single]);
});

it('shows partial answers, and reports nothing found only once every part has answered', () => {
  const part = (destination: string) => ({ origin: 'TPE', destination }) as FlightSearchRequest;
  const parts = [part('NRT,HND'), part('KMJ,OKJ,HIJ'), part('AOJ')];
  const early = mergeSearches(parts, [answer(offer('TPE', 'NRT', 9000)), undefined]);
  assert.equal(early.data?.offers.length, 1);
  assert.deepEqual(early.progress, { waiting: 1, failure: undefined, done: 2, total: 6 });
  assert.equal(mergeSearches(parts, [answer(), undefined]).data, undefined);
  assert.equal(mergeSearches(parts, [answer(), answer()]).data?.offers.length, 0);
  const failure = { error: '連線逾時', at: new Date() };
  const some = mergeSearches(parts, [answer(offer('TPE', 'NRT', 9000)), failure]);
  assert.equal(some.error, undefined);
  assert.equal(some.progress.failure, '連線逾時');
  const none = mergeSearches(parts, [answer(), failure]);
  assert.equal(none.error, '連線逾時');
  assert.equal(none.data, undefined);
});

it('lists the lowest fare of each airport by the end of the whole journey', () => {
  const offers = [offer('TPE', 'NRT', 9000), offer('TPE', 'OKA', null), offer('TPE', 'NRT', 8000), offer('KHH', 'KIX', 5000)];
  assert.deepEqual(airportFares(offers, 'destination'), [
    { code: 'KIX', price: 5000 }, { code: 'NRT', price: 8000 }, { code: 'OKA', price: null },
  ]);
  assert.deepEqual(airportFares(offers, 'origin').map((f) => f.code), ['KHH', 'TPE']);
});

it('books the airports of the chosen flight instead of the whole area', () => {
  const chosen = offer('TPE', 'KIX', 9000, { bookingToken: 'token' });
  const [base] = planSearch({ ...trip, tripType: 'one_way' }, 'serpapi').requests;
  const { request } = planBooking(base, [chosen], chosen, 0, true)!;
  assert.deepEqual([request.origin, request.destination, request.bookingToken], ['TPE', 'KIX', 'token']);
});

it('keeps an area between one-way and round trips, and takes its main airport for several legs', () => {
  assert.equal(switchTrip(trip, 'one_way').destination, '@JP');
  assert.deepEqual(
    switchTrip(trip, 'multi_city').multiLegs.map((l) => l.origin + l.destination),
    ['TPENRT', 'NRTTPE'],
  );
  const legs = [{ origin: 'TPE', destination: '@JP' }];
  const draft = { tripType: 'round_trip', legs, focus: { kind: 'trip' } } as const;
  assert.deepEqual(changeType({ ...draft, legs }, 'multi_city').legs, [{ origin: 'TPE', destination: 'NRT' }]);
  assert.deepEqual(changeType({ ...draft, legs }, 'one_way').legs, legs);
});

it('restores a saved area and rejects one that no longer exists', () => {
  const defaults = { ...trip, destination: 'NRT' };
  const restore = (destination: string) =>
    restoreSearch(JSON.stringify({ ...trip, destination }), defaults, '2027-01-01').destination;
  assert.equal(restore('@kyushu'), '@kyushu');
  assert.equal(restore('@nowhere'), 'NRT');
});

it('drops airports with flights inside Taiwan only when flying abroad', () => {
  assert.ok(!routeCodes('@TW', '@JP')!.from.includes('LZN'));
  assert.ok(!routeCodes('@JP', '@TW')!.to.includes('LZN'));
  assert.ok(routeCodes('@TW', '@JP')!.from.includes('TNN'));
  assert.ok(routeCodes('TSA', '@TW')!.to.includes('LZN'));
});

it('adds only new flights from a closer look at one airport', () => {
  const { data } = answer(offer('TPE', 'NRT', 9000));
  assert.equal(addOffers(data, [offer('TPE', 'NRT', 9000)]), data);
  assert.deepEqual(addOffers(data, [offer('TPE', 'NRT', 9000), offer('TPE', 'KMJ', 5)]).offers.map((o) => o.price), [9000, 5]);
});

it('searches both ways of an area on their own, unless the airport must be the same', () => {
  const round = { ...trip, tripType: 'round_trip' as const, origin: '@TW', destination: '@JP' };
  const open = planSearch(round, 'serpapi');
  assert.deepEqual([open.openJaw, open.split], [true, true]);
  assert.deepEqual(open.requests.map((r) => r.tripType), ['one_way', 'one_way']);
  assert.equal(open.requests[1].origin, open.requests[0].destination);
  assert.equal(planSearch({ ...round, sameAirport: true }, 'serpapi').requests[0].tripType, 'round_trip');
  // Which airport in Taiwan to use is no open jaw.
  assert.equal(planSearch({ ...round, destination: 'LHR' }, 'serpapi').openJaw, false);
});

it('builds a combined search only for matching cabins', () => {
  const round = { ...trip, tripType: 'round_trip' as const, origin: '@TW', destination: '@JP' };
  assert.equal(asOneTicket({ ...round, returnCabinClass: 'business' }, [offer('TPE', 'KIX', 1), offer('NRT', 'TPE', 1)]), undefined);
  const jaw = asOneTicket(round, [offer('TPE', 'KIX', 1), offer('NRT', 'TPE', 1)])!;
  assert.equal(jaw.tripType, 'multi_city');
  assert.deepEqual(jaw.multiLegs.map((l) => l.origin + l.destination), ['TPEKIX', 'NRTTPE']);
  const same = asOneTicket(round, [offer('TPE', 'KIX', 1), offer('KIX', 'TPE', 1)])!;
  assert.deepEqual([same.tripType, same.origin, same.destination], ['round_trip', 'TPE', 'KIX']);
  assert.equal(planSearch(same, 'serpapi').openJaw, false);
});
