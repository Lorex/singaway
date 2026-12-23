import assert from 'node:assert/strict';
import { it } from 'node:test';
import { cabinSummary } from './cabin';

it('uses the returned cabin, including Class suffixes, without assigning a booking code', () => {
  const flightNumber = 'BR 184';
  for (const [travelClass, label] of [
    ['Economy', '經濟艙'],
    ['Premium Economy', '豪華經濟艙'],
    ['Business Class', '商務艙'],
    ['First Class', '頭等艙'],
    ['商務艙', '商務艙'],
    [' ', '艙等 N/A'],
  ]) {
    assert.equal(cabinSummary([{ flightNumber, travelClass }]), label);
  }
  assert.equal(cabinSummary([{ flightNumber }]), '艙等 N/A');
});

it('shows a shared cabin once and names each flight for mixed or incomplete cabins', () => {
  const first = { flightNumber: 'CX 407', travelClass: 'Premium Economy' };
  const second = { flightNumber: 'CX 504' };
  assert.equal(cabinSummary([first, { ...second, travelClass: 'premium_economy' }]), '豪華經濟艙');
  assert.equal(cabinSummary([first, second]), 'CX 407 豪華經濟艙 · CX 504 N/A');
  assert.equal(
    cabinSummary([first, { ...second, travelClass: 'Economy' }]),
    'CX 407 豪華經濟艙 · CX 504 經濟艙',
  );
});
