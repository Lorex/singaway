import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { parseBoard, refreshTerminals } from './providers/aviationstack.js';
import { openTerminals } from './terminals.js';

const DAY = 86_400_000;
const date = '2027-01-15';
const row = (flight: string, to: string, from: string | null, arrival: string | null, shared?: string) => ({
  departure: { iataCode: 'tpe', terminal: from, scheduledTime: date + ' 07:30:00' },
  arrival: { iataCode: to, terminal: arrival, scheduledTime: date + ' 10:00:00' },
  flight: { iataNumber: flight },
  codeshared: shared ? { flight: { iataNumber: shared } } : null,
});

it('learns terminals for a whole airline schedule by flight and route, not by airline', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'singaway-terminals-'));
  const store = openTerminals(join(directory, 'test.sqlite'));
  t.after(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const now = Date.now();
  const board = parseBoard(
    [
      row('CI781', 'SGN', '1', '2'),
      row('CI100', 'NRT', 'T2', 'Terminal 2', 'JL5000'),
      row('CI761', 'CGK', '1', null),
      row('CI763', 'CGK', '2', '3'),
    ],
    'TPE',
    date,
  );
  store.remember(board, now);
  const find = (flightNumber: string, destination: string, at = now) =>
    store.find({ origin: 'TPE', destination, date, flightNumber }, at);

  // The same airline uses two terminals at one airport.
  assert.deepEqual(find('CI 0781', 'SGN'), {
    from: '1',
    to: '2',
    date,
    sameFlight: true,
    fresh: true,
  });
  assert.equal(find('CI100', 'NRT')?.from, '2');
  assert.equal(find('JL5000', 'NRT')?.from, '2');

  // An unlisted flight follows its airline on the route only when that is unambiguous.
  const other = find('CI783', 'SGN');
  assert.equal(other?.from, '1');
  assert.equal(other?.sameFlight, false);
  assert.equal(other?.fresh, false);
  assert.equal(find('CI765', 'CGK')?.from, undefined);
  assert.equal(find('CI765', 'CGK')?.to, '3');
  assert.equal(find('BR381', 'SGN'), undefined);
  assert.equal(find('CI781', 'KIX'), undefined);

  // A later schedule without a terminal must not erase a known one.
  store.remember(parseBoard([row('CI781', 'SGN', null, 'N/A')], 'TPE', date), now + DAY);
  assert.equal(find('CI781', 'SGN')?.to, '2');
  assert.equal(find('CI781', 'SGN', now + 20 * DAY)?.fresh, false);
  assert.equal(find('CI781', 'SGN', now + 100 * DAY), undefined);
});

it('keeps the numbered terminal when another record only says international', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'singaway-terminals-'));
  const store = openTerminals(join(directory, 'test.sqlite'));
  t.after(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const find = (flightNumber: string) =>
    store.find({ origin: 'TPE', destination: 'SGN', date, flightNumber })?.to;
  store.remember(parseBoard([row('CI783', 'SGN', '1', 'I')], 'TPE', date));
  assert.equal(find('CI783'), 'I');
  store.remember(parseBoard([row('BR391', 'SGN', '2', '2')], 'TPE', date));
  assert.equal(find('CI783'), '2');
  store.remember(parseBoard([row('BR391', 'SGN', '2', 'INTL')], 'TPE', date));
  assert.equal(find('BR391'), '2');
  // Two numbers on the route leave the wording as it was published.
  store.remember(parseBoard([row('VJ843', 'SGN', '1', '3')], 'TPE', date));
  assert.equal(find('CI783'), 'I');
});

it('asks once per route, then once per airline for flights that are still unknown', async () => {
  const flight = (flightNumber: string, destination = 'SGN') => ({
    origin: 'TPE',
    destination,
    date: '2099-01-15',
    flightNumber,
  });
  const flights = [flight('CI781'), flight('BR391'), flight('VJ843'), flight('VJ845'), flight('CX451', 'HKG')];
  const calls: string[] = [];
  const run = (result: (kind: string) => object) => {
    calls.length = 0;
    return refreshTerminals(
      flights,
      'key',
      (q) => q.flightNumber.startsWith('VJ'),
      async (q, _key, _today, url) => {
        const kind = url ? 'route ' + q.destination : 'airline ' + q.flightNumber.slice(0, 2);
        calls.push(kind);
        return result(kind) as never;
      },
    );
  };
  assert.equal(await run(() => ({ flights: [] })), undefined);
  assert.deepEqual(calls, ['route SGN', 'route HKG', 'airline VJ']);
  // One failed connection must not leave the other routes empty.
  assert.equal(await run(() => ({ error: '航班資料連線失敗' })), undefined);
  assert.equal(calls.length, 3);
  assert.ok(await run(() => ({ error: '航班動態額度已用完' })));
  assert.equal(calls.length, 1);
});
