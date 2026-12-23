import { TtlCache } from '../cache/ttlCache.js';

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
    const shared = object(f.codeshared ?? flight.codeshared);
    const other = object(shared.flight);
    const live = object(f.live);
    const flightNumber = code(flight.iataNumber ?? flight.iata);
    const day = str(f.flight_date) ?? departure.scheduled?.match(/^\d{4}-\d\d-\d\d/)?.[0] ?? date;
    if (day !== date || departure.iata !== origin || !arrival.iata || !flightNumber) return [];
    return [
      {
        date,
        flightNumber,
        departure,
        arrival,
        status: str(f.flight_status ?? f.status),
        codeshare: code(other.iataNumber ?? shared.flight_iata),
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
let cooldownUntil = 0;
interface FlightQuery {
  origin: string;
  destination: string;
  date: string;
  flightNumber: string;
}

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

export function matchingFlights(flights: Board, q: FlightQuery) {
  const normalize = (s?: string) => s?.replace(/^(.{2})0+(?=\d)/, '$1');
  const flight = normalize(q.flightNumber);
  return flights.filter(
    (f) =>
      f.date === q.date &&
      f.departure.iata === q.origin &&
      f.arrival.iata === q.destination &&
      (normalize(f.flightNumber) === flight || normalize(f.codeshare) === flight),
  );
}

export async function flightBoard(q: FlightQuery, key: string) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  const data = await queryFlights(q, key, today);
  const result = 'flights' in data ? { ...data, flights: matchingFlights(data.flights, q) } : data;
  if (q.date <= today || !key) return result;
  if ('flights' in result && result.flights.some((f) => f.departure.terminal && f.arrival.terminal))
    return result;
  if ('error' in result && !result.retryAfter && result.error !== '此日班表尚未提供') return result;
  const live = await queryFlights({ ...q, date: today }, key, today);
  if ('flights' in live && live.reference) return { ...result, reference: live.reference };
  return result;
}

async function queryFlights(q: FlightQuery, key: string, today: string): Promise<Result> {
  if (!key) return { error: '未設定航班動態來源' };

  const { origin, destination, date } = q;
  const future = date > today;
  const cache = future ? schedules : current;
  const url = operationUrl(q, today);
  const id = url.toString();
  const hit = cache.get(id);
  if (hit) return hit;
  const inFlight = pending.get(id);
  if (inFlight) return inFlight;
  if (future && cooldownUntil > Date.now())
    return { error: '等待航班資料', retryAfter: Math.ceil((cooldownUntil - Date.now()) / 1000) };
  url.searchParams.set('access_key', key);

  async function request(): Promise<Result> {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
      const body = object(await res.json());
      const reason = object(body.error).code;
      if (reason === 'usage_limit_reached') return { error: '航班動態額度已用完' };
      if (res.status === 429) {
        const retryAfter = Math.max(1, Number(res.headers.get('retry-after')) || 60);
        if (future) cooldownUntil = Date.now() + retryAfter * 1000;
        return { error: '航班資料查詢限流', retryAfter };
      }
      if (res.status === 503) return { error: '此日班表尚未提供' };
      if (res.status === 403) return { error: '目前方案未提供此項航班資料' };
      if (res.status === 401) return { error: '航班資料來源驗證失敗' };
      if (!res.ok || !Array.isArray(body.data)) return { error: '航班資料暫時無法取得' };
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
