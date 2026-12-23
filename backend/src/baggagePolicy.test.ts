import assert from 'node:assert/strict';
import { seedBaggage } from '../scripts/seed-baggage.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import Database from 'better-sqlite3';
import { openBaggagePolicy } from './baggagePolicy.js';
import { openFlightStars } from './flightStars.js';

it('installs the policy catalogue twice, preserves stars, and resolves by flight, country and cabin', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'singaway-bags-'));
  const filename = join(directory, 'singaway.sqlite');
  const seed = () => seedBaggage(filename);
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const stars = openFlightStars(filename);
  stars.set('alice', 'serpapi', 'BR184', true);
  stars.close();
  seed();
  const db = new Database(filename);
  const count = () => db.prepare('SELECT count(*) FROM baggage_rules').pluck().get() as number;
  const initial = count();
  assert.ok(initial > 0);
  seed();
  assert.equal(count(), initial);
  db.prepare("UPDATE baggage_seed SET version='older'").run();
  seed();
  assert.equal(count(), initial);
  assert.equal(db.prepare('SELECT flight_numbers FROM starred_flights').pluck().get(), 'BR184');
  assert.ok(
    Number(db.prepare('SELECT count(travel_lote) FROM baggage_reference').pluck().get()) >= 78,
  );
  assert.ok(
    Number(db.prepare('SELECT count(bag_facts) FROM baggage_reference').pluck().get()) >= 97,
  );
  db.close();
  const store = openBaggagePolicy(filename);
  const segment = {
    airline: 'EVA Air',
    flightNumber: 'BR 184',
    travelClass: 'Economy',
    originCode: 'TPE',
    destinationCode: 'NRT',
    originName: '',
    destinationName: '',
    departureTime: '',
    arrivalTime: '',
    durationMinutes: 195,
    extensions: [],
  };
  const offer = { provider: 'serpapi' as const, segments: [segment], extensions: [] };
  const query = (changes: Partial<typeof segment>) =>
    store.lookup({ ...offer, segments: [{ ...segment, ...changes }] });
  try {
    const br = query({});
    assert.equal(br?.standardKg, 23);
    assert.equal(br?.carryKgEach, 7);
    assert.deepEqual(br?.carryCm, [56, 36, 23]);
    assert.equal(br?.linearCm, 158);
    assert.equal(br?.rules.find((r) => r.family === 'Basic')?.pieces, 1);
    assert.equal(
      query({ originCode: 'NRT', destinationCode: 'TPE' })?.rules.find((r) => r.family === 'Basic')
        ?.pieces,
      1,
    );
    assert.equal(
      query({ destinationCode: 'LAX' })?.rules.find((r) => r.family === 'Basic')?.pieces,
      2,
    );
    assert.equal(query({ travelClass: 'Business Class' })?.standardKg, 32);
    assert.equal(
      query({ flightNumber: 'IT 200' })?.rules.find((r) => r.family === 'tigersmart')?.totalKg,
      20,
    );
    assert.equal(query({ flightNumber: 'IT 200' })?.carryTotalKg, 10);
    const uo = query({ flightNumber: 'UO 111', destinationCode: 'HKG' });
    assert.equal(uo?.standardKg, undefined);
    assert.deepEqual(uo?.verifiedFamilies, ['Ultra Lite', 'Lite', 'Essential', 'Max']);
    // Cabin baggage depends on the fare, so the shared fields leave it out.
    assert.ok(uo?.carryRules?.length);
    assert.equal(uo?.carryPieces, undefined);
    // A subsidiary uses the rules of the code that it follows.
    const wizz = { originCode: 'LTN', destinationCode: 'BUD' };
    assert.deepEqual(
      query({ ...wizz, flightNumber: 'W9 1' })?.rules,
      query({ ...wizz, flightNumber: 'W6 1' })?.rules,
    );
    assert.equal(
      query({ flightNumber: 'AM 123', originCode: 'MEX', destinationCode: 'LAX' })?.standardKg,
      25,
    );
    const jl = {
      ...segment,
      airline: '日本航空',
      flightNumber: 'JL 3009',
      originCode: 'NRT',
      destinationCode: 'ITM',
    };
    const connecting = {
      ...jl,
      flightNumber: 'JL 2001',
      originCode: 'ITM',
      destinationCode: 'CTS',
    };
    const domestic = store.lookup({ ...offer, segments: [jl, connecting] });
    assert.equal(domestic?.carryTotalKg, 10);
    assert.equal(domestic?.standardKg, undefined);
    assert.deepEqual(domestic?.flightNumbers, ['JL3009', 'JL2001']);
    assert.equal(store.lookup({ ...offer, segments: [segment, jl] }), undefined);
    const ci = {
      ...segment,
      airline: '中華航空',
      flightNumber: 'CI 123',
      originCode: 'OKA',
      destinationCode: 'TPE',
      travelClass: '',
    };
    assert.equal(
      store.lookup({ ...offer, segments: [ci] }, 'economy')?.verifiedFamilies?.length,
      4,
    );
    assert.equal(
      store.lookup({ ...offer, segments: [{ ...ci, travelClass: 'Business' }] }, 'economy')
        ?.standardKg,
      32,
    );
    const nu = query({ flightNumber: 'NU 308', destinationCode: 'OKA' });
    assert.equal(nu?.rules[0]?.pieces, 2);
    assert.equal(nu?.carryTotalKg, 10);
    assert.equal(nu?.carryKgEach, undefined);
    assert.equal(nu?.carryLinearCm, 115);
    assert.equal(nu?.linearCm, 203);
    const batteries = store
      .special('CI', 'TPE', 'NRT', 'economy')
      ?.rules.filter((r) => r.category === 'battery');
    assert.ok(batteries?.length && batteries.every((r) => r.text && r.source.startsWith('http')));
    assert.equal(store.special('W9', 'LTN', 'BUD', 'economy')?.policy, 'W6');
    assert.equal(store.special('99', 'TPE', 'NRT', 'economy'), undefined);
    assert.equal(query({ travelClass: '' }), undefined);
    assert.equal(query({ originCode: 'ZZZ' }), undefined);
    assert.equal(store.lookup({ ...offer, segments: [segment, segment] }), undefined);
    assert.equal(store.lookup({ ...offer, provider: 'mock' }), undefined);
    assert.equal(
      store.lookup({ ...offer, extensions: ['Operated by another airline'] }),
      undefined,
    );
  } finally {
    store.close();
  }
});
