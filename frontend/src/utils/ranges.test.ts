import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { TimeSlot } from './format';
import { customRange, matchesDepartureSlot, priceBounds, priceLabel, slotRange, toSlot, withinPrice } from './ranges';

it('filters by a departure range that the user set, both ends included', () => {
  const slot = toSlot(9 * 60, 13 * 60 + 30);
  assert.equal(slot, '09:00-13:30');
  const times = ['08:59', '09:00', '13:30', '13:31'];
  assert.deepEqual(
    times.filter((t) => matchesDepartureSlot(slot, '2027-01-06 ' + t)),
    ['09:00', '13:30'],
  );
  assert.ok(matchesDepartureSlot(toSlot(18 * 60, 1440), '2027-01-06 23:59'));
  assert.equal(matchesDepartureSlot(slot, ''), false);
  assert.equal(toSlot(0, 1440), 'all');
});

it('starts the handles at the chosen period and rejects broken ranges', () => {
  assert.deepEqual(slotRange('morning'), [360, 720]);
  assert.deepEqual(slotRange('09:00-13:30'), [540, 810]);
  assert.deepEqual(slotRange('exclude_morning'), [0, 1440]);
  for (const broken of ['13:30-09:00', '09:00-25:00', '9-13', 'morning'])
    assert.equal(customRange(broken as TimeSlot), undefined);
});

it('limits prices at either end and names the range', () => {
  const both = { min: 10000, max: 15000 };
  assert.deepEqual([9999, 10000, 15000, 15001, null].map((p) => withinPrice(p, both)), [
    false, true, true, false, false,
  ]);
  assert.ok(withinPrice(null, { min: null, max: null }));
  assert.ok(withinPrice(90000, { min: 10000, max: null }));
  assert.equal(priceLabel(both, 'TWD'), '$10,000–$15,000');
  assert.equal(priceLabel({ min: null, max: 15000 }, 'TWD'), '$15,000 以下');
  assert.equal(priceLabel({ min: 10000, max: null }, 'TWD'), '$10,000 以上');
  assert.deepEqual(priceBounds([10045, 57560]), { min: 10000, max: 57600, step: 100 });
});
