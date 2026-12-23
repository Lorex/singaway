import { codeshareStore, flightCode, type FlightQuery } from '../codeshares.js';
import { TtlCache } from '../cache/ttlCache.js';
import { noteQuota, noteQuotaUsedUp } from '../quota.js';
import { terminalStore } from '../terminals.js';

type Fields = Record<string, unknown>;
const object = (v: unknown): Fields => (v && typeof v === 'object' ? (v as Fields) : {});
const str = (v: unknown) =>
  typeof v === 'string' || typeof v === 'number' ? String(v).trim() || undefined : undefined;
const code = (v: unknown) => str(v)?.replace(/\s/g, '').toUpperCase();
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function endpoint(v: unknown) {
  const a = object(v);
  return {
    iata: code(a.iataCode ?? a.iata),
    terminal: code(a.terminal),
    gate: code(a.gate),
    scheduled: str(a.scheduledTime ?? a.scheduled),
    estimated: str(a.estimated),
    actual: str(a.actual),
    delay: number(a.delay),
    belt: str(a.baggage),
    timezone: str(a.timezone),
  };
}

export function parseBoard(rows: unknown[], origin: string, date: string) {
  return rows.flatMap((row) => {
    const f = object(row);
    const departure = endpoint(f.departure);
    const arrival = endpoint(f.arrival);
    const flight = object(f.flight);
    const airline = object(f.airline);
    const aircraft = object(f.aircraft);
    const live = object(f.live);
    const flightNumber = flightCode(flight.iataNumber ?? flight.iata);
    const codeshares = new Set<string>();
    for (const entry of [f.codeshared, flight.codeshared].flat()) {
      const shared = object(entry);
      const other = object(shared.flight);
      const id = flightCode(other.iataNumber ?? other.iata ?? shared.flight_iata);
      if (id && id !== flightNumber) codeshares.add(id);
    }
    const day = str(f.flight_date) ?? departure.scheduled?.match(/^\d{4}-\d\d-\d\d/)?.[0] ?? date;
    if (day !== date || departure.iata !== origin || !arrival.iata || !flightNumber) return [];
    return [
      {
        date,
        flightNumber,
        departure,
        arrival,
        status: str(f.flight_status ?? f.status),
        codeshare: [...codeshares][0],
        codeshares: [...codeshares],
        airline: str(airline.name),
        aircraft: str(aircraft.modelText ?? aircraft.modelCode ?? aircraft.iata ?? aircraft.icao),
        registration: code(aircraft.registration),
        live:
          number(live.latitude) != null && number(live.longitude) != null
            ? {
                latitude: number(live.latitude),
                longitude: number(live.longitude),
                altitude: number(live.altitude),
                speed: number(live.speed_horizontal),
                updated: str(live.updated),
              }
            : undefined,
      },
    ];
  });
}

type Board = ReturnType<typeof parseBoard>;
type Result =
  | { flights: Board; fetchedAt: string; reference?: ReturnType<typeof recentTerminals> }
  | { error: string; retryAfter?: number };
const schedules = new TtlCache<Result>(6 * 3600);
const current = new TtlCache<Result>(300);
const pending = new Map<string, Promise<Result>>();
const noSchedule = '此日班表尚未提供';
const noKey = '未設定航班動態來源';
const noQuota = '航班動態額度已用完';
const badKey = '航班資料來源驗證失敗';
const noPlan = '目前方案未提供此項航班資料';
let cooldownUntil = 0;
let exhaustedUntil = 0;

export function operationUrl(q: FlightQuery, today: string) {
  const { origin, destination, date, flightNumber } = q;
  const future = date > today;
  const url = new URL('https://api.aviationstack.com/v1/' + (future ? 'flightsFuture' : 'flights'));
  if (future) {
    url.searchParams.set('iataCode', origin);
    url.searchParams.set('type', 'departure');
    url.searchParams.set('date', date);
    url.searchParams.set('airline_iata', flightNumber.slice(0, 2));
    // flight_number=CI110 returned no rows for a confirmed CI110 departure.
    // Share the airline schedule and match the full IATA number locally.
  } else {
    url.searchParams.set('dep_iata', origin);
    url.searchParams.set('arr_iata', destination);
    url.searchParams.set('flight_iata', flightNumber);
    if (date < today) url.searchParams.set('flight_date', date);
  }
  return url;
}

// Never associate a gate, delay or status from another day with the booked flight.
export function recentTerminals(rows: unknown[], q: FlightQuery) {
  for (const row of [...rows].sort((a, b) =>
    String(object(b).flight_date).localeCompare(String(object(a).flight_date)),
  )) {
    const date = str(object(row).flight_date);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const [f] = parseBoard([row], q.origin, date);
    if (!f || f.arrival.iata !== q.destination || f.flightNumber !== q.flightNumber) continue;
    if (f.departure.terminal || f.arrival.terminal)
      return { date, from: f.departure.terminal, to: f.arrival.terminal };
  }
}

function localTime(row: Board[number]) {
  return row.departure.scheduled?.match(/(?:^|[T ])(\d{2}:\d{2})/)?.[1];
}

export function matchingFlights(flights: Board, q: FlightQuery) {
  const id = flightCode(q.flightNumber);
  if (!id) return [];
  return flights.filter(
    (f) =>
      f.date === q.date &&
      f.departure.iata === q.origin &&
      f.arrival.iata === q.destination &&
      (!q.departureTime || !localTime(f) || localTime(f) === q.departureTime) &&
      (f.flightNumber === id || f.codeshares.includes(id)),
  );
}

function partners(rows: Board, id: string) {
  return new Set(rows.flatMap((f) => [f.flightNumber, ...f.codeshares]).filter((n) => n !== id));
}

type Lookup = (q: FlightQuery) => Promise<Result>;

// Never follow an airline's entire schedule. Reverse only links on this flight,
// plus candidate numbers supplied by the booking API for this exact segment.
export async function resolveCodeshares(
  q: FlightQuery,
  today: string,
  lookup: Lookup,
  cache?: ReturnType<typeof codeshareStore>,
) {
  const id = flightCode(q.flightNumber)!;
  const request = { ...q, flightNumber: id };
  // An airline board can contain other explicit pairs. Save those too, without
  // sending any extra requests or extending the lifetime of a cached board.
  async function read(query: FlightQuery) {
    const result = await lookup(query);
    if (cache && 'flights' in result) {
      const links = result.flights.flatMap((row) => {
        const departureTime = localTime(row);
        if (!row.codeshares.length || !departureTime || !row.departure.iata || !row.arrival.iata)
          return [];
        return [
          {
            date: row.date,
            origin: row.departure.iata,
            destination: row.arrival.iata,
            departureTime,
            flightNumber: row.flightNumber,
            partners: row.codeshares,
          },
        ];
      });
      try {
        cache.remember(
          result.flights,
          links,
          Date.parse(result.fetchedAt) + (q.date > today ? 21600 : 300) * 1000,
        );
      } catch {
        console.warn('[SingAway] 共掛快取無法寫入');
      }
    }
    return result;
  }
  const known = new Set<string>();
  try {
    for (const n of cache?.get(request) ?? []) known.add(n);
  } catch {
    console.warn('[SingAway] 共掛快取無法讀取');
  }
  const data = await read(request);
  const flights = 'flights' in data ? matchingFlights(data.flights, request) : [];
  const found = partners(flights, id);
  const candidates = new Set(found);
  for (const raw of q.marketedAs ?? []) {
    const number = flightCode(raw);
    if (number && number !== id) candidates.add(number);
  }
  let fetchedAt = 'flights' in data ? data.fetchedAt : undefined;
  // An absent airline board may still be reachable from the partner's number.
  if ('flights' in data || data.error === noSchedule) {
    for (const other of candidates) {
      if (known.has(other)) continue;
      const reverse = await read({ ...request, flightNumber: other, marketedAs: undefined });
      if ('error' in reverse) {
        if (reverse.retryAfter || reverse.error === noQuota) break;
        continue;
      }
      // Same departure time alone does not establish a codeshare.
      const related = matchingFlights(matchingFlights(reverse.flights, request), {
        ...request,
        flightNumber: other,
      });
      if (!related.length) continue;
      for (const n of partners(related, id)) found.add(n);
      if (!flights.length) flights.push(...related);
      fetchedAt ??= reverse.fetchedAt;
    }
  }
  const codeshares = [...new Set([...found, ...known])];
  if (!fetchedAt && 'error' in data) return { ...data, codeshares };
  return { flights, codeshares, fetchedAt };
}

/** Fill in blank terminals and correct records that name the wrong one, such as a domestic terminal. */
function withTerminals<T extends Awaited<ReturnType<typeof readBoard>>>(result: T, q: FlightQuery): T {
  try {
    const store = terminalStore();
    const known = store.find(q);
    const from = (value?: string) =>
      store.correct(q.origin, q.destination, 'from', value) ?? known?.from;
    const to = (value?: string) => store.correct(q.destination, q.origin, 'to', value) ?? known?.to;
    return {
      ...result,
      ...('flights' in result &&
        result.flights && {
          flights: result.flights.map((f) =>
            f.departure.iata === q.origin && f.arrival.iata === q.destination
              ? {
                  ...f,
                  departure: { ...f.departure, terminal: from(f.departure.terminal) },
                  arrival: { ...f.arrival, terminal: to(f.arrival.terminal) },
                }
              : f,
          ),
        }),
      ...('reference' in result &&
        result.reference && {
          reference: {
            ...result.reference,
            from: from(result.reference.from),
            to: to(result.reference.to),
          },
        }),
    };
  } catch {
    console.warn('[SingAway] 航廈資料無法讀取');
    return result;
  }
}

export async function flightBoard(q: FlightQuery, key: string) {
  return withTerminals(await readBoard(q, key), q);
}

async function readBoard(q: FlightQuery, key: string) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  let cache;
  try {
    cache = codeshareStore();
  } catch {
    console.warn('[SingAway] 共掛快取無法開啟');
  }
  const result = await resolveCodeshares(
    q,
    today,
    (query) => queryFlights(query, key, today),
    cache,
  );
  if (q.date <= today || !key) return result;
  if (result.flights?.some((f) => f.departure.terminal && f.arrival.terminal)) return result;
  if ('error' in result && !result.retryAfter && result.error !== noSchedule) return result;
  const live = await queryFlights({ ...q, date: today }, key, today);
  if ('flights' in live && live.reference) return { ...result, reference: live.reference };
  return result;
}

// Recent flights of every airline on a route. This is available on all plans, unlike
// flightsFuture, and more reliable than the routes endpoint, which kept outdated terminals.
export function routeUrl(q: Pick<FlightQuery, 'origin' | 'destination'>) {
  const url = new URL('https://api.aviationstack.com/v1/flights');
  url.searchParams.set('dep_iata', q.origin);
  url.searchParams.set('arr_iata', q.destination);
  url.searchParams.set('limit', '100');
  return url;
}

/** Recent departures or arrivals of a whole airport, to learn which terminal each airline uses. */
export function airportUrl(side: 'dep' | 'arr', code: string) {
  const url = new URL('https://api.aviationstack.com/v1/flights');
  url.searchParams.set(side + '_iata', code);
  url.searchParams.set('limit', '100');
  return url;
}

const groupBy = (flights: FlightQuery[], id: (q: FlightQuery) => string) => {
  const groups = new Map<string, FlightQuery[]>();
  for (const q of flights) groups.set(id(q), [...(groups.get(id(q)) ?? []), q]);
  return groups;
};

/** Run tasks a few at a time, and stop when one returns a result. */
async function firstOf<T, R>(items: T[], task: (item: T) => Promise<R | undefined>) {
  const queue = [...items];
  let found: R | undefined;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length && !found) found = (await task(queue.shift()!)) ?? found;
    }),
  );
  return found;
}

/**
 * Look up the routes of these flights, then the airports and the dated schedule for flights whose
 * terminals are still unknown. Terminals are stored on arrival, and an answer without terminals is
 * remembered too, so that the next list does not ask again. Returns a failure only when it also
 * applies to the next route, such as a rate limit or an exhausted quota.
 */
export async function refreshTerminals(
  flights: FlightQuery[],
  key: string,
  store: Pick<ReturnType<typeof terminalStore>, 'find' | 'due' | 'asked'>,
  query = queryFlights,
) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  const blocks = (r: Result) =>
    'error' in r && [noKey, noQuota, badKey].includes(r.error);
  const ask = (days: number) => async ([id, q, url]: [string, FlightQuery, URL]) => {
    if (!store.due(id, days)) return;
    const result = await query({ ...q, date: today }, key, today, url);
    if ('flights' in result) store.asked(id);
    else if (blocks(result) || result.retryAfter) return result;
  };
  const missing = () => flights.flatMap((q) => {
    const found = store.find(q);
    return found?.from && found.to ? [] : [{ q, found }];
  });

  const routes = [...groupBy(flights, (q) => q.origin + ' ' + q.destination)];
  let failure = await firstOf(
    routes.map(([id, [q]]): [string, FlightQuery, URL] => [id, q, routeUrl(q)]),
    ask(1),
  );
  if (failure) return failure;

  const airports = new Map<string, [string, FlightQuery, URL]>();
  for (const { q, found } of missing()) {
    if (!found?.from) airports.set('dep ' + q.origin, ['dep ' + q.origin, q, airportUrl('dep', q.origin)]);
    if (!found?.to)
      airports.set('arr ' + q.destination, ['arr ' + q.destination, q, airportUrl('arr', q.destination)]);
  }
  failure = await firstOf([...airports.values()], ask(7));
  if (failure) return failure;

  const left = missing().map(({ q }) => q).filter((q) => q.date > today);
  for (const [id, [q]] of groupBy(left, (f) => [f.origin, f.date, f.flightNumber.slice(0, 2)].join(' '))) {
    if (!store.due(id, 1)) continue;
    const result = await query(q, key, today);
    if ('error' in result && blocks(result)) return result;
    // Future schedules need a paid plan and have their own rate limit. Leave the rest unanswered.
    if ('error' in result && (result.retryAfter || result.error === noPlan)) return;
    if ('flights' in result || result.error === noSchedule) store.asked(id);
  }
}

function rememberTerminals(rows: unknown[], origin: string, date: string) {
  try {
    terminalStore().remember(
      rows.flatMap((row) => parseBoard([row], origin, str(object(row).flight_date) ?? date)),
    );
  } catch {
    console.warn('[SingAway] 航廈資料無法寫入');
  }
}

async function queryFlights(
  q: FlightQuery,
  key: string,
  today: string,
  url = operationUrl(q, today),
): Promise<Result> {
  if (!key) return { error: noKey };

  const { origin, destination, date } = q;
  const future = date > today;
  const cache = future ? schedules : current;
  const id = url.toString();
  const hit = cache.get(id);
  if (hit) return hit;
  const inFlight = pending.get(id);
  if (inFlight) return inFlight;
  if (exhaustedUntil > Date.now()) return { error: noQuota };
  if (future && cooldownUntil > Date.now())
    return { error: '等待航班資料', retryAfter: Math.ceil((cooldownUntil - Date.now()) / 1000) };
  url.searchParams.set('access_key', key);

  async function request(): Promise<Result> {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
      noteQuota(res.headers);
      const body = object(await res.json());
      const reason = object(body.error).code;
      if (reason === 'usage_limit_reached') {
        exhaustedUntil = Date.now() + 15 * 60 * 1000;
        noteQuotaUsedUp();
        return { error: noQuota };
      }
      if (res.status === 429) {
        const retryAfter = Math.max(1, Number(res.headers.get('retry-after')) || 60);
        if (future) cooldownUntil = Date.now() + retryAfter * 1000;
        return { error: '航班資料查詢限流', retryAfter };
      }
      if (res.status === 503) return { error: noSchedule };
      if (res.status === 403) return { error: noPlan };
      if (res.status === 401) return { error: badKey };
      if (!res.ok || !Array.isArray(body.data)) return { error: '航班資料暫時無法取得' };
      rememberTerminals(body.data, origin, date);
      const result = {
        flights: parseBoard(body.data, origin, date),
        fetchedAt: new Date().toISOString(),
        reference: date === today ? recentTerminals(body.data, q) : undefined,
      };
      cache.set(id, result);
      return result;
    } catch {
      return { error: '航班資料連線失敗' };
    } finally {
      pending.delete(id);
    }
  }
  const task = request();
  pending.set(id, task);
  return task;
}
