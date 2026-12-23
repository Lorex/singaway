import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { SearchFormValues } from '../components/SearchForm';
import { applyRoute } from './journey';
import { changeType, clickAirport, nextFrom, routeStops, type RouteDraft } from './routeDraft';

const trip = { kind: 'trip' } as const;
const leg = (origin: string, destination: string) => ({ origin, destination });
const click = (draft: RouteDraft, codes: string) => codes.split(' ').reduce(clickAirport, draft);
const text = (draft: RouteDraft) => draft.legs.map((l) => l.origin + '-' + l.destination).join(' ');

it('starts a new route when a finished one is clicked again', () => {
  const start: RouteDraft = { tripType: 'round_trip', legs: [leg('TPE', 'NRT')], focus: trip };
  const first = click(start, 'KHH');
  assert.deepEqual([first.legs, first.from], [[], 'KHH']);
  const done = click(first, 'KIX');
  assert.equal(text(done), 'KHH-KIX');
  assert.equal(nextFrom(done), undefined);
  assert.equal(text(click(done, 'HKG SIN')), 'HKG-SIN');
});

it('strings legs together and starts again after the fourth', () => {
  const legs = [leg('TPE', 'NRT'), leg('NRT', 'TPE')];
  const start: RouteDraft = { tripType: 'multi_city', legs, focus: trip };
  const three = click(start, 'TPE HKG SIN TPE');
  assert.equal(text(three), 'TPE-HKG HKG-SIN SIN-TPE');
  assert.deepEqual(routeStops(three), ['TPE', 'HKG', 'SIN', 'TPE']);
  assert.equal(click(three, 'TPE'), three);
  const four = click(three, 'KIX');
  assert.equal(four.legs.length, 4);
  assert.equal(click(four, 'BKK').from, 'BKK');
});

it('visits an airport more than once, but never flies from an airport to itself', () => {
  const start: RouteDraft = { tripType: 'multi_city', legs: [], focus: trip };
  const draft = click(start, 'TPE NRT NRT TPE NRT');
  assert.equal(text(draft), 'TPE-NRT NRT-TPE TPE-NRT');
  assert.deepEqual(routeStops(draft), ['TPE', 'NRT', 'TPE', 'NRT']);
});

it('changes only the chosen leg, so that a trip can leave from another airport', () => {
  const draft: RouteDraft = {
    tripType: 'multi_city',
    legs: [leg('TPE', 'NRT'), leg('NRT', 'TPE')],
    focus: { kind: 'leg', leg: 1 },
  };
  const half = click(draft, 'KIX');
  assert.equal(text(half), 'TPE-NRT NRT-TPE');
  const done = click(half, 'KHH');
  assert.equal(text(done), 'TPE-NRT KIX-KHH');
  assert.deepEqual(routeStops(done), ['TPE', 'NRT', 'KIX', 'KHH']);
  assert.equal(text(click(done, 'FUK TSA')), 'TPE-NRT FUK-TSA');
});

it('changes one end, then goes back to drawing', () => {
  const draft: RouteDraft = {
    tripType: 'one_way',
    legs: [leg('TPE', 'NRT')],
    focus: { kind: 'end', leg: 0, end: 'destination' },
  };
  assert.equal(nextFrom(draft), 'TPE');
  const done = click(draft, 'KIX');
  assert.equal(text(done), 'TPE-KIX');
  assert.deepEqual(done.focus, trip);
  assert.equal(text(click(draft, 'TPE')), 'NRT-TPE');
});

it('chooses the ticket type from the number of legs drawn', () => {
  const values = {
    tripType: 'multi_city',
    origin: 'TPE',
    destination: 'NRT',
    outboundDate: '2027-01-01',
    returnDate: '2027-01-06',
    multiLegs: [
      { ...leg('TPE', 'NRT'), date: '2027-02-01' },
      { ...leg('NRT', 'TPE'), date: '2027-02-05' },
    ],
    slots: ['morning', 'evening'],
  } as SearchFormValues;
  const three = applyRoute(values, [leg('TPE', 'HKG'), leg('HKG', 'SIN'), leg('SIN', 'TPE')]);
  assert.deepEqual(three.multiLegs?.map((l) => l.date), ['2027-02-01', '2027-02-05', '2027-02-08']);
  assert.equal(three.tripType, 'multi_city');
  const one = applyRoute(values, [leg('TPE', 'HKG')]);
  assert.deepEqual(
    [one.tripType, one.origin, one.destination, one.outboundDate, one.returnDate],
    ['one_way', 'TPE', 'HKG', '2027-02-01', '2027-02-05'],
  );
  const round = { ...values, tripType: 'round_trip' } as SearchFormValues;
  assert.deepEqual(applyRoute(round, [leg('KHH', 'KIX')]), { ...round, ...leg('KHH', 'KIX') });
  // The type can also be changed on the map.
  const several = applyRoute(round, [leg('KHH', 'KIX'), leg('NGO', 'TPE')], 'multi_city');
  assert.deepEqual(several.multiLegs, [
    { ...leg('KHH', 'KIX'), date: '2027-01-01' },
    { ...leg('NGO', 'TPE'), date: '2027-01-06' },
  ]);
  const back = applyRoute(values, [leg('KHH', 'KIX')], 'round_trip');
  assert.deepEqual(
    [back.tripType, back.origin, back.outboundDate, back.returnDate],
    ['round_trip', 'KHH', '2027-02-01', '2027-02-05'],
  );
});

it('keeps the first leg when the ticket type changes', () => {
  const round: RouteDraft = { tripType: 'round_trip', legs: [leg('TPE', 'NRT')], focus: trip };
  const several = changeType(round, 'multi_city');
  assert.equal(text(click(several, 'HKG')), 'TPE-NRT NRT-HKG');
  assert.equal(text(changeType(click(several, 'HKG'), 'one_way')), 'TPE-NRT');
  // A departure that was just chosen is not lost.
  assert.equal(text(click(changeType(click(round, 'KHH'), 'multi_city'), 'KIX SIN')), 'KHH-KIX KIX-SIN');
  assert.equal(changeType(round, 'round_trip'), round);
});
