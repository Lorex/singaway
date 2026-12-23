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

it('applies what an airport shows to flights that were never looked up', () => {
  const store = openTerminals(':memory:');
  const live = (flight: string, from: string, to: string, terminals: [string | null, string | null], operating?: string) => ({
    flight_date: date,
    departure: { iata: from, terminal: terminals[0] },
    arrival: { iata: to, terminal: terminals[1] },
    flight: { iata: flight, codeshared: operating ? { flight_iata: operating } : null },
  });
  const learn = (rows: ReturnType<typeof live>[]) =>
    store.remember(rows.flatMap((r) => parseBoard([r], r.departure.iata, date)));
  const find = (flightNumber: string, origin: string, destination: string) => {
    const { from, to, sameFlight } = store.find({ origin, destination, date, flightNumber }) ?? {};
    return { from, to, sameFlight };
  };
  learn([
    ...['ICN', 'PUS', 'HKG', 'BKK', 'NRT'].map((to, i) => live('CI10' + i, 'KHH', to, ['I', null])),
    ...['MFM', 'TPE', 'SIN', 'BKK', 'KHH', 'ICN'].map((from, i) => live('RF20' + i, from, 'CJJ', [null, null])),
    ...['TPE', 'KHH', 'HAN', 'BKK', 'SIN'].map((from, i) => live('KE30' + i, from, 'ICN', [null, '2'])),
    ...['HKG', 'MNL', 'HAN', 'BKK'].map((from, i) => live('TW40' + i, from, 'ICN', [null, '1'])),
    // The marketing number of another airline must not count for that airline.
    ...['FRA', 'MUC', 'VIE'].map((from, i) => live('TW90' + i, from, 'ICN', [null, '2'], 'KE95' + i)),
  ]);
  // One international building, and an airport without numbers.
  assert.deepEqual(find('IT666', 'KHH', 'CJJ'), { from: 'I', to: 'M', sameFlight: false });
  // Airlines are divided over the terminals of an airport.
  assert.equal(find('KE777', 'KHH', 'ICN').to, '2');
  assert.equal(find('TW777', 'KHH', 'ICN').to, '1');
  assert.equal(find('XX777', 'KHH', 'ICN').to, undefined);
  // The answer for the flight itself comes first, except where it cannot be right.
  learn([live('KE777', 'KHH', 'ICN', ['D', '1'])]);
  assert.deepEqual(find('KE777', 'KHH', 'ICN'), { from: 'I', to: '1', sameFlight: true });
  assert.equal(store.correct('KHH', 'OKA', 'from', 'D'), 'I');
  assert.equal(store.correct('ICN', 'OKA', 'to', 'T2'), '2');
  store.close();
});

it('asks for the route, then the airport, then the airline schedule, and not twice', async (t) => {
  const store = openTerminals(':memory:');
  t.after(() => store.close());
  const flight = (flightNumber: string, destination = 'SGN') => ({
    origin: 'TPE',
    destination,
    date: '2099-01-15',
    flightNumber,
  });
  const flights = [flight('CI781'), flight('VJ843'), flight('VJ845'), flight('CX451', 'HKG')];
  const calls: string[] = [];
  const run = (result: (kind: string) => object) => {
    calls.length = 0;
    return refreshTerminals(flights, 'key', store, async (q, _key, _today, url) => {
      const [from, to] = ['dep_iata', 'arr_iata'].map((name) => url?.searchParams.get(name) ?? '');
      const kind = url ? from + '>' + to : 'airline ' + q.flightNumber.slice(0, 2);
      calls.push(kind);
      return result(kind) as never;
    });
  };
  // A failure that also applies to other routes stops the lookup. Others leave the rest running.
  assert.ok(await run(() => ({ error: '航班動態額度已用完' })));
  assert.ok(calls.length <= 2);
  assert.equal(await run(() => ({ error: '航班資料連線失敗' })), undefined);
  assert.equal(calls.length, 8);

  const answer = (kind: string) => {
    if (kind === 'TPE>SGN') store.remember(parseBoard([row('CI781', 'SGN', '1', '2')], 'TPE', date));
    return { flights: [] };
  };
  assert.equal(await run(answer), undefined);
  assert.deepEqual(calls, [
    'TPE>SGN',
    'TPE>HKG',
    'TPE>',
    '>SGN',
    '>HKG',
    'airline VJ',
    'airline CX',
  ]);
  assert.equal(await run(answer), undefined);
  assert.deepEqual(calls, []);
});
