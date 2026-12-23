import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { flightStarKey, openFlightStars, rankStarredFlights } from './flightStars.js';
import { searchMockFlights } from './providers/mock.js';

it('matches normalized flight numbers in order and rejects incomplete itineraries', () => {
  const key = (...numbers: string[]) =>
    flightStarKey(numbers.map((flightNumber) => ({ flightNumber })));
  assert.equal(key(' it 0203 '), 'IT203');
  assert.equal(key('CI 001A'), 'CI1A');
  assert.equal(key('GK 54', 'GK 230'), 'GK54/GK230');
  assert.notEqual(key('GK54', 'GK230'), key('GK230', 'GK54'));
  assert.equal(key('GK54', ''), null);
  assert.equal(key('GK54/GK230'), null);
  assert.equal(key(), null);
});

it('persists stars across database reopen and isolates browsers and providers', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'singaway-stars-'));
  const filename = join(dir, 'data', 'stars.sqlite');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const first = openFlightStars(filename);
  try {
    first.set('alice', 'mock', 'BR198', true);
    first.set('alice', 'mock', 'BR198', true);
    first.set('alice', 'mock', 'GK54/GK230', true);
  } finally {
    first.close();
  }
  const reopened = openFlightStars(filename);
  try {
    assert.deepEqual(reopened.list('alice', 'mock'), new Set(['BR198', 'GK54/GK230']));
    assert.equal(reopened.list('bob', 'mock').size, 0);
    assert.equal(reopened.list('alice', 'serpapi').size, 0);
    reopened.set('alice', 'mock', 'BR198', false);
    reopened.set('alice', 'mock', 'BR198', false);
    assert.deepEqual(reopened.list('alice', 'mock'), new Set(['GK54/GK230']));
  } finally {
    reopened.close();
  }
});

it('ranks matching flights across dates without modifying shared search results', () => {
  for (const outboundDate of ['2027-01-06', '2027-02-15']) {
    const { offers } = searchMockFlights({
      origin: 'TPE',
      destination: 'NRT',
      outboundDate,
      tripType: 'one_way',
      adults: 1,
      currency: 'TWD',
      cabinClass: 'economy',
      provider: 'mock',
    });
    const before = structuredClone(offers);
    const ranked = rankStarredFlights(offers, new Set(['IT200']));
    assert.equal(ranked[0].starKey, 'IT200');
    assert.equal(ranked[0].starred, true);
    assert.deepEqual(
      ranked.slice(1).map((o) => o.id),
      before.filter((o) => o.id !== ranked[0].id).map((o) => o.id),
    );
    assert.deepEqual(offers, before);
    assert.equal(
      rankStarredFlights(offers, new Set()).some((o) => o.starred),
      false,
    );
  }
});
