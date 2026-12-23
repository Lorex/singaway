import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { SearchFormValues } from '../components/SearchForm';
import { areas } from '../data/areas';
import type { FlightOffer, FlightSearchRequest, FlightSearchResponse } from '../types/flight';
import { areaPlan, areaQueue, closerSearch, mergeSearches } from './areaSearch';
import { asOneTicket, planSearch, splitSearch } from './flightPlan';
import { switchTrip } from './journey';
import { busy, followUps, routePairs, searchBudget } from './overlap';
import { canFly, mainAirports, placeCodes, placeName, routeProblem } from './places';
import { changeType } from './routeDraft';

const form = (origin: string, destination: string) => ({
  tripType: 'round_trip', origin, destination, outboundDate: '2027-01-10',
  returnDate: '2027-01-15', adults: 1, currency: 'TWD', cabinClass: 'economy',
}) as SearchFormValues;
const request = (a: string, b: string) => planSearch(form(a, b), 'mock').requests[0];
const flight = (pair: string) => ({
  id: pair, segments: [{ originCode: pair.slice(0, 3), destinationCode: pair.slice(3) }],
}) as FlightOffer;
const answer = (pair = '', count = 0) => ({
  at: new Date(), data: { meta: {}, offers: Array(count).fill(flight(pair)) } as FlightSearchResponse,
});

function verify(parts: FlightSearchRequest[]) {
  for (const part of parts) {
    const [from, to] = [part.origin!.split(','), part.destination!.split(',')];
    for (const list of [from, to]) {
      assert.ok(list.length <= 10 && list.every(Boolean));
      assert.ok(list.filter((c) => busy.has(c)).length <= 5);
    }
    assert.ok(from.every((a) => !to.includes(a)));
  }
  const pairs = parts.flatMap(routePairs);
  assert.equal(pairs.length, new Set(pairs).size);
  return pairs.sort();
}

// At every non-leaf, put all 300 flights on just one route to keep the most work outstanding.
function stress(whole: FlightSearchRequest) {
  const plan = areaPlan(whole);
  const results: Record<string, ReturnType<typeof answer>> = {};
  let queue = areaQueue(plan, results);
  while (queue.size !== Object.keys(results).length) {
    for (const [key, part] of queue) {
      results[key] ??= answer(routePairs(part)[0], 300);
    }
    queue = areaQueue(plan, results);
  }
  return queue.size;
}

const jk = '@japan-korea';
for (const [a, b] of [
  [jk, jk], ['@JP', '@JP'], ['@TW', '@TW'], ['@US', '@US'], ['@TH', '@TH'],
  ['@JP', '@city-TYO'], ['@city-TYO', '@JP'], [jk, '@JP'], ['@JP', jk],
  ['@kansai', '@JP'], ['NRT', '@JP'], ['@TW', 'TPE'],
]) {
  it('partitions ' + a + ' → ' + b, () => {
    const whole = request(a, b);
    const parts = splitSearch(whole);
    const cities = areas.filter((area) => area.id.startsWith('@city-'));
    const expected = placeCodes(a).flatMap((x) => placeCodes(b)
      .filter((y) => x !== y && !cities.some(({ codes }) => codes.includes(x) && codes.includes(y)))
      .map((y) => x + y));
    assert.deepEqual(verify(parts), expected.sort());
    const initial = areaPlan(whole).parts.length;
    const maximum = stress(whole);
    assert.ok(initial <= maximum && maximum <= 60);
    if (a === '@US' || a === jk) assert.equal(maximum, 60);
    console.log(placeName(a), '→', placeName(b), '航線', expected.length,
      '完整分批', parts.length, '首批', initial, '滿載最多', maximum);
  });
}

it('preserves the actual non-overlapping batches and never auto-expands even at 300', () => {
  for (const [area, sizes] of [['@JP', [5, 2, 10, 10, 9]], [jk, [5, 5, 1, 10, 10, 10]]] as const) {
    for (const reverse of [false, true]) {
      const whole = reverse ? request(area, '@TW') : request('@TW', area);
      const parts = splitSearch(whole);
      const end = reverse ? 'origin' : 'destination';
      assert.deepEqual(parts.map((p) => p[end]!.split(',').length), sizes);
      for (const part of parts) assert.equal(part[reverse ? 'destination' : 'origin'], 'TPE,TSA,KHH,RMQ,HUN,CYI,MZG,TNN');
      assert.equal(stress(whole), sizes.length);
      console.log(placeName(reverse ? area : '@TW'), '→', placeName(reverse ? '@TW' : area), '首批與最多', sizes.length);
    }
  }
});

it('blocks only impossible pairs and picks distinct cities in the form and on the map', () => {
  for (const [a, b] of [['NRT', 'NRT'], ['NRT', 'HND'], ['KIX', 'ITM'], ['ICN', 'GMP'],
    ['NRT', '@city-TYO'], ['@city-TYO', '@city-TYO']]) {
    assert.match(routeProblem(a, b)!, a === b && a === 'NRT' ? /同一座機場/ : /同一座城市/);
  }
  for (const code of [jk, '@JP', '@TW', '@US', '@TH']) {
    const v = form(code, code);
    assert.equal(routeProblem(code, code), undefined);
    const { origin, destination } = switchTrip(v, 'multi_city').multiLegs[0];
    assert.ok(canFly(origin, destination));
    const map = changeType({ tripType: 'one_way', legs: [v], focus: { kind: 'trip' } }, 'multi_city');
    assert.deepEqual(map.legs, [{ origin, destination }]);
    assert.ok(planSearch(v, 'mock').openJaw);
    assert.equal(planSearch({ ...v, sameAirport: true }, 'mock').split, false);
  }
  assert.deepEqual(mainAirports(form('@JP', '@city-TYO')), { origin: 'KIX', destination: 'NRT' });
  const ticket = asOneTicket(form('@JP', '@JP'), [flight('NRTKIX'), flight('KIXNRT')])!;
  assert.equal(request(ticket.origin, ticket.destination).tripType, 'round_trip');
});

it('splits only missing routes and stops at 299, complete coverage, or a single origin', () => {
  const part = { ...request('@JP', '@JP'), origin: 'KIX,FUK,CTS', destination: 'HND,NRT' };
  const key = JSON.stringify(part);
  const plan = { whole: part, parts: [part], routes: new Set(routePairs(part)) };
  const full = answer('KIXHND', 300);
  const queue = areaQueue(plan, { [key]: full });
  const children = [...queue.values()].slice(1);
  assert.deepEqual(verify(children), routePairs(part).filter((r) => r !== 'KIXHND').sort());
  assert.equal(areaQueue(plan, { [key]: answer('KIXHND', 299) }).size, 1);
  const complete = answer('KIXHND', 300);
  complete.data.offers.splice(0, 6, ...routePairs(part).map(flight));
  assert.equal(areaQueue(plan, { [key]: complete }).size, 1);
  assert.deepEqual(followUps({ ...part, origin: 'CTS' }, new Set(['CTSNRT'])), []);
  const partial = mergeSearches([...queue.values()], [full, ...children.map(() => undefined)], plan.routes);
  assert.equal(partial.progress.done, 1);
  assert.equal(partial.data?.offers.length, 1);
  const merged = mergeSearches([...queue.values(), part], [full, ...children.map(() => answer()), full], plan.routes);
  assert.equal(merged.progress.done, 6);
  assert.equal(merged.progress.total, 6);
  assert.equal(merged.data?.offers.length, 1);
});

it('accounts for unsent routes at the limit and lets either airport refine without same-city pairs', () => {
  const plan = areaPlan(request('@US', '@US'));
  const { progress } = mergeSearches(plan.parts, plan.parts.map(() => answer()), plan.routes, true);
  assert.equal(plan.parts.length, searchBudget);
  assert.equal(progress.remaining!.size, progress.total - progress.done);
  assert.ok(progress.done < progress.total);
  const jp = request('@JP', '@JP');
  for (const ends of [{ origin: 'NRT', destination: '' }, { origin: '', destination: 'HND' }]) {
    const pairs = verify(closerSearch(jp, ends));
    assert.equal(pairs.length, 34);
    assert.ok(!pairs.includes('NRTHND'));
  }
  assert.deepEqual(closerSearch(jp, { origin: 'NRT', destination: 'HND' }), []);
});

it('keeps issued refinements when a failed batch succeeds late, without exceeding the budget', () => {
  const plan = areaPlan(request('@JP', '@JP'));
  const [failed, ...rest] = plan.parts;
  const results: Record<string, ReturnType<typeof answer> | { at: Date; error: string }> = {
    [JSON.stringify(failed)]: { at: new Date(), error: 'retry' },
  };
  for (const part of rest.reverse()) results[JSON.stringify(part)] = answer(routePairs(part)[0], 300);
  const before = areaQueue(plan, results);
  assert.equal(before.size, searchBudget);
  delete results[JSON.stringify(failed)];
  results[JSON.stringify(failed)] = answer(routePairs(failed)[0], 300);
  assert.deepEqual([...areaQueue(plan, results).keys()], [...before.keys()]);
});

it('counts airport refinements once and leaves full single-origin omissions unconfirmed', () => {
  const first = { ...request('@JP', '@JP'), origin: 'NRT', destination: 'KIX,CTS,FUK' };
  const routes = new Set(routePairs(first));
  const saturated = answer('NRTKIX', 300);
  const one = mergeSearches([first], [saturated], routes);
  assert.deepEqual(one.progress.remaining, new Set(['NRTCTS', 'NRTFUK']));
  const closer = { ...first, destination: 'KIX,CTS' };
  const more = mergeSearches([first, closer], [saturated, answer('NRTKIX', 1)], routes);
  assert.deepEqual(more.progress.remaining, new Set(['NRTFUK']));
  assert.equal(more.progress.done, 2);
  assert.equal(more.data?.offers.length, 1);
});
