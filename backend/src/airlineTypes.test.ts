import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { seedBaggage } from '../scripts/seed-baggage.mjs';
import { openAirlineTypes } from './airlineTypes.js';
import type { FlightOffer } from './providers/types.js';

it('tells low-cost trips apart from a freshly seeded database', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'singaway-types-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, 'singaway.sqlite');
  seedBaggage(filename);
  const types = openAirlineTypes(filename);
  const trip = (...flights: [flightNumber: string, operatedBy?: string][]) =>
    types.lowCost({
      segments: flights.map(([flightNumber, operatedBy]) => ({ flightNumber, operatedBy })),
    } as FlightOffer);

  for (const number of ['IT 200', 'MM 620', 'TR 874', 'UO113', '7C 2602', 'ak 170', 'TW 668'])
    assert.equal(trip([number]), 'all', number);
  for (const number of ['CI 100', 'BR 184', 'JX 800', 'SQ 877', 'CX 531', 'NH 852'])
    assert.equal(trip([number]), 'none', number);
  assert.equal(trip(['IT 200'], ['MM 10']), 'all');
  assert.equal(trip(['CI 100'], ['MM 10']), 'some');

  // A low-cost airline can fly under the number of another one.
  assert.equal(trip(['VN 7100', 'Pacific Airlines']), 'all');
  assert.equal(trip(['SQ 8500', 'Scoot for Singapore Airlines']), 'all');
  // Regional arms fly the flights of their full-service parent.
  for (const [number, operator] of [['PR 2900', 'PAL Express'], ['NH 800', 'Air Japan'],
    ['JL 60', 'J-Air'], ['EY 20', 'Getjet Airlines for Etihad Airways']])
    assert.equal(trip([number, operator]), 'none', operator);
});
