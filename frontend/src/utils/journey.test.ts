import { it } from 'node:test';
import assert from 'node:assert/strict';
import { editLeg, restoreSearch, switchTrip, slotChange, presets } from './journey';
import { getDepartureTimeSlot } from './format';
import { matchesDepartureSlot } from './ranges';
import type { SearchFormValues } from '../components/SearchForm';

const trip: SearchFormValues = {
  origin: 'TPE',
  destination: 'NRT',
  tripType: 'round_trip',
  outboundDate: '2027-01-06',
  returnDate: '2027-01-11',
  multiLegs: [
    { origin: 'TPE', destination: 'KIX', date: '2027-01-06' },
    { origin: 'KIX', destination: 'TPE', date: '2027-01-11' },
  ],
  adults: 2,
  cabinClass: 'economy',
  currency: 'TWD',
  direct: false,
};
it('applies the four local departure intervals including midnight boundaries', () => {
  assert.deepEqual(
    ['00:00', '05:59', '06:00', '11:59', '12:00', '17:59', '18:00', '23:59'].map(
      getDepartureTimeSlot,
    ),
    ['redeye', 'redeye', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening'],
  );
  assert.equal(getDepartureTimeSlot(''), null);
  assert.deepEqual(
    slotChange({ ...trip, slots: presets.早去晚回 }, 0, 'afternoon').slots,
    presets.午去晚回,
  );
});
it('excludes only evening departures outbound and morning departures inbound', () => {
  const draft = { ...trip, slots: presets.不要鳥時段 };
  const restored = restoreSearch(JSON.stringify(draft), trip, '2026-12-23');
  const times = ['00:00', '05:59', '06:00', '11:59', '12:00', '17:59', '18:00', '23:59'];
  const visible = restored.slots?.map((slot) =>
    times.filter((time) => matchesDepartureSlot(slot, time)),
  );
  assert.deepEqual(visible, [
    ['00:00', '05:59', '06:00', '11:59', '12:00', '17:59'],
    ['00:00', '05:59', '12:00', '17:59', '18:00', '23:59'],
  ]);
});

it('edits return airports in reverse and keeps independent multi-city legs', () => {
  const changed = editLeg(trip, 1, { origin: 'FUK', destination: 'KHH', date: '2027-01-12' });
  assert.equal(changed.origin, 'KHH');
  assert.equal(changed.destination, 'FUK');
  const multi = switchTrip(changed, 'multi_city');
  assert.equal(multi.multiLegs[1].origin, 'FUK');
  assert.equal(multi.multiLegs[1].date, '2027-01-12');
  assert.equal(switchTrip(multi, 'one_way').destination, 'FUK');
});
it('restores travel preferences, handles broken storage and shifts expired dates together', () => {
  const old = {
    ...trip,
    slots: presets.只要紅眼,
    outboundDate: '2025-01-01',
    returnDate: '2025-01-03',
  };
  const restored = restoreSearch(JSON.stringify(old), trip, '2026-12-23');
  assert.equal(restored.outboundDate, trip.outboundDate);
  assert.equal(restored.returnDate, '2027-01-08');
  assert.deepEqual(restored.slots, ['redeye', 'redeye']);
  assert.equal(restoreSearch('{', trip, '2026-12-23'), trip);
  const custom = { ...trip, slots: ['09:00-13:30', 'all'] };
  assert.deepEqual(restoreSearch(JSON.stringify(custom), trip, '2026-12-23').slots, custom.slots);
  const broken = JSON.stringify({ ...trip, slots: ['13:30-09:00'] });
  assert.equal(restoreSearch(broken, trip, '2026-12-23'), trip);
});

it('preserves separate preferred and strict red-eye choices in the search draft', () => {
  const draft = { ...trip, slots: presets.盡量紅眼 };
  assert.deepEqual(restoreSearch(JSON.stringify(draft), trip, '2026-12-23').slots, [
    'prefer_redeye',
    'prefer_redeye',
  ]);
  assert.deepEqual(slotChange(draft, 1, 'redeye').slots, ['prefer_redeye', 'redeye']);
});
