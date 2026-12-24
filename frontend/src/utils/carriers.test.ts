import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { FlightOffer } from '../types/flight';
import { matchesCarriers } from './carriers';

it('keeps trips flown wholly by one kind of airline', () => {
  const fits = (lowCost: FlightOffer['lowCost']) =>
    (['any', 'full', 'low'] as const).filter((limit) => matchesCarriers({ lowCost } as FlightOffer, limit));
  assert.deepEqual(fits('none'), ['any', 'full']);
  assert.deepEqual(fits('all'), ['any', 'low']);
  assert.deepEqual(fits('some'), ['any']);
  assert.deepEqual(fits(undefined), ['any']);
});
