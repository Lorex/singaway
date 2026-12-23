import assert from 'node:assert/strict';
import { it } from 'node:test';
import { marketingFlights } from './marketingFlights';
import type { BookingOption, FlightOffer } from '../types/flight';
import {
  matchFlight,
  formatOperation,
  formatFlightNumber,
  resolveTerminal,
  routeKey,
  listedSegments,
} from './operations';
import { serviceText } from './flightServices';
import { fareTerms } from './fareTerms';

const s = {
  flightNumber: 'CI 0110',
  originCode: 'TPE',
  destinationCode: 'FUK',
  departureTime: '2026-12-25 06:50',
  arrivalTime: '2026-12-25 10:00',
  travelClass: 'Economy',
  airline: '華航',
  originName: '桃園',
  destinationName: '福岡',
  durationMinutes: 130,
  extensions: [],
};
const op = {
  flightNumber: 'CI110',
  date: '2026-12-25',
  departure: { iata: 'TPE', terminal: '2' },
  arrival: { iata: 'FUK', terminal: 'I' },
};
it('checks flight number, airports and date and prefers a direct match over a codeshare', () => {
  const shared = { ...op, flightNumber: 'JL5126', codeshare: 'CI110' };
  const both = matchFlight([shared, op], s)!;
  assert.equal(both.flightNumber, 'CI110');
  assert.equal(both.codeshare, 'JL5126');
  assert.equal(matchFlight([shared], s)?.flightNumber, 'JL5126');
  assert.equal(matchFlight([op], { ...s, originCode: 'TSA' }), undefined);
  assert.equal(matchFlight([op], { ...s, destinationCode: 'KIX' }), undefined);
  assert.equal(matchFlight([op], { ...s, departureTime: '2026-12-26 06:50' }), undefined);
  assert.equal(matchFlight([op], { ...s, flightNumber: 'CI111' }), undefined);
  assert.match(formatOperation({ ...both, status: 'landed' }), /已抵達/);
});
it('preserves a free checked bag with unknown weight', () => {
  const ticket = fareTerms({
    currency: 'TWD',
    baggagePrices: ['1 free carry-on', '1st checked bag free'],
  });
  assert.equal(ticket.weight, '');
  assert.equal(serviceText(ticket.checked), '第 1 件託運免費');
  assert.equal(ticket.bagFee, '免費');
  assert.equal(
    fareTerms({ currency: 'TWD', baggagePrices: ['手提行李 7 kg，託運行李 20 kg'] }).weight,
    '20 kg',
  );
});

it('provides Jetstar terminal guidance', async () => {
  const { terminalReference } = await import('./operations');
  const leg = { ...s, flightNumber: 'GK 54', destinationCode: 'KIX' };
  const second = { ...s, flightNumber: 'GK 230', originCode: 'KIX', destinationCode: 'NRT' };
  assert.equal(terminalReference(leg, false)?.terminal, '1');
  assert.equal(terminalReference(second, true)?.terminal, '3');
});

it('keeps multiple confirmed numbers on the route only and checks scheduled time', () => {
  const otherTime = {
    ...op,
    departure: { ...op.departure, scheduled: '2026-12-25 09:25' },
    codeshares: ['AA123'],
  };
  const match = matchFlight(
    [otherTime, { ...op, codeshares: ['JL5126', 'JL 5126', 'MH123', 'CI110'] }],
    s,
  )!;
  assert.deepEqual(match.codeshares.map(formatFlightNumber), ['JL 5126', 'MH 123']);
  assert.equal(formatOperation(match), '');
});

it('maps ticket marketing hints by segment and skips ambiguous or identical flight numbers', () => {
  const second = { ...s, flightNumber: 'JL 2001', originCode: 'FUK', destinationCode: 'CTS' };
  const back = { ...s, flightNumber: 'CI 111', originCode: 'CTS', destinationCode: 'TPE' };
  const offers = [{ segments: [s, second] }, { segments: [back] }] as FlightOffer[];
  const hints = marketingFlights(offers, [
    { marketedAs: ['CI 110', 'AA 123', 'JL 5127'] },
    { marketedAs: ['AA 124', 'JL 5128'] },
    {
      tickets: {
        departing: { marketedAs: ['JL 5126', 'AA123'] },
        returning: { marketedAs: ['JL 5128'] },
      },
    },
  ] as BookingOption[]);
  assert.deepEqual([...hints.get(routeKey(s))!], ['JL5126']);
  assert.deepEqual([...hints.get(routeKey(second))!], ['AA123']);
  assert.deepEqual([...hints.get(routeKey(back))!], ['JL5127', 'JL5128']);
});

it('shows both terminals for collapsed Taipei–Kansai offers in either direction', () => {
  for (const [carrier, tpe, kix] of [
    ['JX', '1', '1'],
    ['CI', '2', '1'],
    ['BR', '2', '1'],
    ['MM', '1', '2'],
    ['IT', '1', '1'],
    ['VZ', '1', '1'],
    ['AK', '1', '1'],
    ['GK', '1', '1'],
  ]) {
    const outbound = { ...s, flightNumber: carrier + ' 123', destinationCode: 'KIX' };
    const inbound = { ...outbound, originCode: 'KIX', destinationCode: 'TPE' };
    assert.equal(resolveTerminal(outbound, false)?.terminal, tpe, carrier);
    assert.equal(resolveTerminal(outbound, true)?.terminal, kix, carrier);
    assert.equal(resolveTerminal(inbound, false)?.terminal, kix, carrier);
    assert.equal(resolveTerminal(inbound, true)?.terminal, tpe, carrier);
  }
});

it('applies terminal references by route and never lets empty placeholders override good data', () => {
  const leg = {
    ...s,
    flightNumber: 'JX 822',
    destinationCode: 'KIX',
    originTerminal: 'N/A',
    destinationTerminal: ' ',
  };
  assert.equal(resolveTerminal(leg, false)?.terminal, '1');
  assert.equal(resolveTerminal({ ...leg, destinationCode: 'BKK' }, false), undefined);
  assert.equal(resolveTerminal({ ...leg, flightNumber: 'XX 123' }, true), undefined);
  const board = { flights: [], reference: { date: '2026-12-23', from: '3', to: 'N/A' } };
  assert.equal(resolveTerminal(leg, false, board)?.terminal, '3');
  assert.equal(resolveTerminal(leg, true, board)?.terminal, '1');
  assert.equal(resolveTerminal({ ...leg, originTerminal: '2' }, false, board)?.terminal, '2');
  assert.deepEqual(resolveTerminal({ ...s, originTerminal: '1' }, false, { flights: [op] }), {
    terminal: '2',
  });
  assert.equal(
    resolveTerminal({ ...s, originTerminal: '1' }, false, {
      flights: [{ ...op, date: '2026-12-24' }],
    })?.terminal,
    '1',
  );
});

it('uses stored schedules for collapsed offers and marks only other dates as a reference', () => {
  const stored = { from: '1', to: '2', date: '2026-12-25', sameFlight: true, fresh: true };
  const leg = { ...s, flightNumber: 'CI 781', destinationCode: 'SGN' };
  assert.deepEqual(resolveTerminal(leg, false, undefined, stored), { terminal: '1' });
  assert.deepEqual(resolveTerminal(leg, true, undefined, stored), { terminal: '2' });
  assert.ok(resolveTerminal(leg, false, undefined, { ...stored, date: '2026-12-20' })?.url);
  assert.ok(resolveTerminal(leg, false, undefined, { ...stored, sameFlight: false })?.url);
  // A known route overrides the general airline table (CI uses terminal 2 for Japan).
  const osaka = { ...leg, destinationCode: 'KIX' };
  assert.equal(resolveTerminal(osaka, false, undefined, stored)?.terminal, '1');
});

it('requests the first and last flight of each offer once', () => {
  const via = { ...s, flightNumber: 'CX 565', destinationCode: 'HKG' };
  const last = { ...s, flightNumber: 'CX 799', originCode: 'HKG', destinationCode: 'SGN' };
  const direct = { ...s, flightNumber: 'CX 0531', destinationCode: 'NRT' };
  const listed = [...listedSegments([{ segments: [via, last] }, { segments: [via] }, { segments: [direct] }]).values()];
  assert.equal(listed.length, 3);
  assert.equal(listedSegments([{ segments: [{ ...s, flightNumber: '' }] }]).size, 0);
});
