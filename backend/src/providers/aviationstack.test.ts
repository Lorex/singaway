import assert from 'node:assert/strict';
import { it } from 'node:test';
import { openCodeshares } from '../codeshares.js';
import { parseBoard, resolveCodeshares } from './aviationstack.js';

it('reads future departure boards and codeshares, skipping other airports and dates', () => {
  const row = {
    departure: { iataCode: 'TPE', terminal: '2', scheduledTime: '2026-12-25 06:50:00' },
    arrival: { iataCode: 'FUK', terminal: 'i', gate: '55' },
    flight: { iataNumber: 'JL5126' },
    codeshared: { flight: { iataNumber: 'CI110' } },
    aircraft: { modelText: 'Airbus A330-302' },
  };
  const rows = parseBoard(
    [
      null,
      {},
      row,
      { ...row, flight_date: '2026-12-24' },
      { ...row, departure: { iataCode: 'KHH' } },
    ],
    'TPE',
    '2026-12-25',
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].arrival.terminal, 'I');
  assert.equal(rows[0].arrival.gate, '55');
  assert.equal(rows[0].codeshare, 'CI110');
  assert.equal(rows[0].aircraft, 'Airbus A330-302');
});

it('preserves live data and treats baggage as a carousel number', () => {
  const [f] = parseBoard(
    [
      {
        flight_date: '2026-12-22',
        flight_status: 'landed',
        departure: { iata: 'TPE', gate: 'C7', delay: 0 },
        arrival: { iata: 'FUK', terminal: 'I', baggage: 23 },
        flight: { iata: 'BR104', codeshared: { flight_iata: 'NH123' } },
        aircraft: { registration: 'B-16218' },
        live: { latitude: 23.5, longitude: 120, speed_horizontal: 500 },
      },
    ],
    'TPE',
    '2026-12-22',
  );
  assert.equal(f.status, 'landed');
  assert.equal(f.codeshare, 'NH123');
  assert.equal(f.departure.delay, 0);
  assert.equal(f.arrival.belt, '23');
  assert.equal(f.live?.speed, 500);
  assert.equal(f.registration, 'B-16218');
});

it('uses endpoint-specific flight filters with a full IATA designator', async () => {
  const { operationUrl } = await import('./aviationstack.js');
  const query = { origin: 'TPE', destination: 'KIX', date: '2027-01-06', flightNumber: 'GK54' };
  const schedule = operationUrl(query, '2026-12-23');
  assert.equal(schedule.pathname, '/v1/flightsFuture');
  assert.equal(schedule.searchParams.get('airline_iata'), 'GK');
  assert.equal(schedule.searchParams.has('flight_number'), false);
  assert.equal(schedule.searchParams.get('date'), query.date);
  assert.equal(schedule.searchParams.get('iataCode'), 'TPE');
  assert.equal(schedule.searchParams.has('flight_iata'), false);
  const today = operationUrl(query, query.date);
  assert.equal(today.searchParams.get('flight_iata'), 'GK54');
  assert.equal(today.searchParams.get('arr_iata'), 'KIX');
  assert.equal(today.searchParams.has('flight_date'), false);
  assert.equal(operationUrl(query, '2027-01-07').searchParams.get('flight_date'), query.date);
});

it('narrows a carrier schedule by market, date and codeshare and never copies another day’s gate', async () => {
  const { matchingFlights, recentTerminals } = await import('./aviationstack.js');
  const q = { origin: 'TPE', destination: 'FUK', date: '2026-12-25', flightNumber: 'CI110' };
  const row = {
    departure: { iata: 'TPE', terminal: '2', gate: 'B1' },
    arrival: { iata: 'FUK', terminal: 'I', gate: '55' },
    flight: { iata: 'CI110' },
    flight_date: q.date,
  };
  const rows = parseBoard(
    [
      row,
      { ...row, flight: { iata: 'CI128' } },
      { ...row, flight: { iata: 'JL5126', codeshared: { flight_iata: 'CI110' } } },
    ],
    q.origin,
    q.date,
  );
  assert.deepEqual(
    matchingFlights(rows, q).map((f) => f.flightNumber),
    ['CI110', 'JL5126'],
  );
  assert.equal(matchingFlights(rows, { ...q, destination: 'NRT' }).length, 0);
  assert.equal(matchingFlights(rows, { ...q, date: '2027-01-06' }).length, 0);
  assert.deepEqual(recentTerminals([row], q), { date: q.date, from: '2', to: 'I' });
  assert.equal(recentTerminals([row], { ...q, flightNumber: 'CI128' }), undefined);
});

const oka = {
  origin: 'OKA',
  destination: 'TPE',
  date: '2027-01-11',
  flightNumber: 'CI121',
  departureTime: '11:55',
};
const today = '2026-12-23';
function departure(iataNumber: string, shared?: string, time = '11:55') {
  return {
    departure: { iataCode: 'OKA', scheduledTime: oka.date + ' ' + time + ':00', gate: '42' },
    arrival: { iataCode: 'TPE' },
    flight: { iataNumber },
    codeshared: shared ? { flight: { iataNumber: shared } } : null,
  };
}
function board(...rows: unknown[]) {
  return { flights: parseBoard(rows, oka.origin, oka.date), fetchedAt: new Date().toISOString() };
}

it('checks a sales number against the partner schedule and indexes only explicit pairs both ways', async (t) => {
  const cache = openCodeshares(':memory:');
  t.after(() => cache.close());
  const calls: string[] = [];
  const result = await resolveCodeshares(
    { ...oka, marketedAs: ['JL 5133', 'jl5133', 'CI0121'] },
    today,
    async ({ flightNumber }) => {
      calls.push(flightNumber);
      return flightNumber === 'CI121'
        ? board(departure('CI121'))
        : board(departure('JL5133', 'CI121'), departure('JL5135', 'CI123', '20:25'));
    },
    cache,
  );
  assert.deepEqual(calls, ['CI121', 'JL5133']);
  assert.deepEqual(result.codeshares, ['JL5133']);
  assert.equal(result.flights?.[0].flightNumber, 'CI121');
  assert.deepEqual(cache.get(oka), ['JL5133']);
  assert.deepEqual(cache.get({ ...oka, flightNumber: 'JL5133' }), ['CI121']);
  assert.deepEqual(cache.get({ ...oka, date: '2027-01-12' }), []);
  assert.deepEqual(cache.get({ ...oka, destination: 'KHH' }), []);
  assert.deepEqual(cache.get({ ...oka, departureTime: '12:10' }), []);
  assert.deepEqual(cache.get({ ...oka, flightNumber: 'CI123', departureTime: '20:25' }), [
    'JL5135',
  ]);
  const again = await resolveCodeshares(oka, today, async () => board(departure('CI121')), cache);
  assert.deepEqual(again.codeshares, ['JL5133']);
});

it('queries a declared partner once and keeps the primary flight if the reverse lookup fails', async () => {
  const calls: string[] = [];
  const result = await resolveCodeshares(
    { ...oka, flightNumber: 'JL5133' },
    today,
    async ({ flightNumber }) => {
      calls.push(flightNumber);
      if (flightNumber === 'CI121') return { error: '航班資料查詢限流', retryAfter: 60 };
      return board(departure('JL5133', 'CI121'));
    },
  );
  assert.deepEqual(calls, ['JL5133', 'CI121']);
  assert.deepEqual(result.codeshares, ['CI121']);
  assert.equal(result.flights?.[0].departure.gate, '42');
});

it('rejects links based solely on a marketed number, departure time or another service', async () => {
  const result = await resolveCodeshares(
    { ...oka, marketedAs: ['JL5133'] },
    today,
    async ({ flightNumber }) =>
      flightNumber === 'CI121'
        ? board(departure('CI121'))
        : board(
            departure('JL5133'),
            departure('JL5133', 'CI121', '20:25'),
            departure('JL5133', 'CI123'),
          ),
  );
  assert.deepEqual(result.codeshares, []);
});

it('deduplicates multiple future and live aliases and ignores the primary number', () => {
  const [row] = board({
    ...departure('CI121'),
    codeshared: [{ flight: { iataNumber: 'JL5133' } }, { flight: { iataNumber: 'CI0121' } }],
    flight: { iata: 'CI121', codeshared: [{ flight_iata: 'jl 5133' }, { flight_iata: 'MH5597' }] },
  }).flights;
  assert.deepEqual(row.codeshares, ['JL5133', 'MH5597']);
});
