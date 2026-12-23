import assert from 'node:assert/strict';
import { it } from 'node:test';
import { priceSteps } from './priceSteps';

it('offers round price limits that each admit more flights', () => {
  const steps = priceSteps([12142, 10045, 10935, 12089, 13228, 14783, 26922, 57560]);
  assert.deepEqual(steps, [11000, 13000, 15000, 27000]);
  assert.deepEqual(priceSteps([]), []);
  // One price leaves nothing to choose.
  assert.deepEqual(priceSteps([9800, 9800]), []);
  assert.ok(priceSteps([95, 120, 180, 260]).every((n) => n >= 95 && n < 260));
});
