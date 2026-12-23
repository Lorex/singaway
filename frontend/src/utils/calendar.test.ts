import assert from 'node:assert/strict';
import { it } from 'node:test';
import { monthDays, monthStart, openingMonth, tripDays, tripRange } from './calendar';

it('previews the trip that choosing the hovered day would give', () => {
  const [date, end] = ['2027-01-07', '2027-01-27'];
  assert.deepEqual(tripRange(date, end, true), { from: date, to: end });
  assert.deepEqual(tripRange(date, end, true, '2027-01-30'), { from: date, to: '2027-01-30' });
  assert.deepEqual(tripRange(date, end, true, '2027-01-10'), { from: date, to: '2027-01-10' });
  // Days before departure cannot be chosen as a return.
  assert.deepEqual(tripRange(date, end, true, '2027-01-02'), { from: date, to: end });
  assert.deepEqual(tripRange(date, end, false, '2027-01-20'), { from: '2027-01-20', to: end });
  assert.deepEqual(tripRange(date, end, false, '2027-02-03'), {
    from: '2027-02-03',
    to: '2027-02-03',
  });
  assert.deepEqual(tripRange(date, undefined, false, '2027-02-03'), { from: date, to: date });
  assert.equal(tripDays(date, '2027-01-30'), 24);
  assert.equal(tripDays(date, date), 1);
});

it('opens on months that show both ends of a trip where they fit', () => {
  const open = (value: string, start: string, months = 2) => openingMonth(value, start, months);
  assert.equal(open('2027-01-07', '2027-01-07'), '2027-01-01');
  assert.equal(open('2027-01-27', '2027-01-07'), '2027-01-01');
  assert.equal(open('2027-01-03', '2026-12-28'), '2026-12-01');
  assert.equal(open('2027-04-03', '2027-01-28'), '2027-03-01');
  assert.equal(open('2027-02-03', '2027-01-28', 1), '2027-02-01');
  assert.equal(monthStart('2026-12-31', 1), '2027-01-01');
  assert.equal(monthDays('2028-02-01').length, 29);
});
