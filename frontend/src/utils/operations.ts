import type { FlightSegment } from '../types/flight';
import { extractDate, extractTime } from './format';

interface Movement {
  iata: string;
  terminal?: string;
  gate?: string;
  belt?: string;
  scheduled?: string;
  estimated?: string;
  actual?: string;
  delay?: number;
  timezone?: string;
}
export interface Operation {
  date: string;
  flightNumber: string;
  departure: Movement;
  arrival: Movement;
  aircraft?: string;
  airline?: string;
  registration?: string;
  status?: string;
  codeshare?: string;
  codeshares?: string[];
  live?: {
    latitude: number;
    longitude: number;
    altitude?: number;
    speed?: number;
    updated?: string;
  };
}

export function normalizeFlight(n?: string) {
  return n
    ?.replace(/\s/g, '')
    .toUpperCase()
    .replace(/^(.{2})0+(?=\d)/, '$1');
}

export function routeKey(s: FlightSegment) {
  return [
    s.originCode,
    s.destinationCode,
    extractDate(s.departureTime),
    normalizeFlight(s.flightNumber),
    extractTime(s.departureTime),
  ].join('/');
}

export function matchFlight(flights: Operation[], s: FlightSegment) {
  const id = normalizeFlight(s.flightNumber);
  if (!id) return;
  const same = flights.filter(
    (f) =>
      f.date === extractDate(s.departureTime) &&
      f.departure.iata === s.originCode &&
      f.arrival.iata === s.destinationCode &&
      (!f.departure.scheduled ||
        extractTime(f.departure.scheduled) === extractTime(s.departureTime)),
  );
  const numbers = (f: Operation) =>
    [f.flightNumber, f.codeshare, ...(f.codeshares ?? [])].map(normalizeFlight);
  const connected = same.filter((f) => numbers(f).includes(id));
  const match = connected.find((f) => normalizeFlight(f.flightNumber) === id) ?? connected[0];
  if (!match) return;
  const codeshares = [
    ...new Set(connected.flatMap(numbers).filter((n): n is string => !!n && n !== id)),
  ];
  return { ...match, codeshare: codeshares[0], codeshares };
}

/** Opens SeatMaps.com's own route search. Its `s` parameter is Base64 over UTF-16LE JSON, hence the zero bytes. */
export function seatMapUrl({ flightNumber, departureTime, originCode, destinationCode }: FlightSegment) {
  const airline = normalizeFlight(flightNumber)?.match(/^([A-Z0-9]{2})\d{1,4}$/)?.[1];
  const date = extractDate(departureTime);
  if (!airline || !date || !originCode || !destinationCode) return undefined;
  const search = JSON.stringify({ airline, date, from: originCode, to: destinationCode, count: 1 });
  return 'https://seatmaps.com/zh-TW/?' + new URLSearchParams({ s: btoa(search.replace(/./g, '$&\0')) });
}

export function formatFlightNumber(number: string) {
  return number.replace(/^(.{2})(\d)/, '$1 $2');
}

const statuses: Record<string, string> = {
  scheduled: '預定起飛',
  active: '飛行中',
  landed: '已抵達',
  cancelled: '已取消',
  incident: '異常',
  diverted: '轉降',
  unknown: '狀態未提供',
};

export function formatOperation(op: Operation) {
  const { departure, arrival, live } = op;
  const times = (m: Movement, label: string) => {
    const time = m.actual || m.estimated;
    const delay = m.delay != null && m.delay > 0 ? '延誤 ' + m.delay + ' 分' : '';
    if (!time && !delay) return;
    return [time && (m.actual ? '實際' : '預計'), label, time && extractTime(time), delay]
      .filter(Boolean)
      .join(' ');
  };
  return [
    op.status && statuses[op.status],
    times(departure, '起飛'),
    times(arrival, '抵達'),
    op.registration && '機號 ' + op.registration,
    live && '位置 ' + live.latitude.toFixed(2) + ', ' + live.longitude.toFixed(2),
    live?.altitude != null && '高度 ' + Math.round(live.altitude) + ' m',
    live?.speed != null && '時速 ' + Math.round(live.speed) + ' km/h',
    live?.updated && '更新 ' + extractTime(live.updated) + ' UTC',
  ]
    .filter(Boolean)
    .join(' · ');
}

function knownTerminal(value?: string) {
  const terminal = value?.trim();
  return terminal && !/^(?:N\/?A|unknown|null|[-—])$/i.test(terminal) ? terminal : undefined;
}

export interface KnownTerminals {
  from?: string;
  to?: string;
  date: string;
  sameFlight: boolean;
  fresh: boolean;
}

/** The segments whose terminals a collapsed card shows, one entry per flight. */
export function listedSegments(offers: { segments: FlightSegment[] }[]) {
  const found = new Map<string, FlightSegment>();
  for (const { segments } of offers)
    for (const s of [segments[0], segments.at(-1)])
      if (s?.departureTime && /^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(normalizeFlight(s.flightNumber) ?? ''))
        found.set(routeKey(s), s);
  return found;
}

export function resolveTerminal(
  s: FlightSegment,
  arrival: boolean,
  board?: { flights: Operation[]; reference?: { date: string; from?: string; to?: string } },
  stored?: KnownTerminals,
): { terminal: string; usual?: boolean } | undefined {
  const op = board && matchFlight(board.flights, s);
  const value =
    knownTerminal(arrival ? op?.arrival.terminal : op?.departure.terminal) ??
    knownTerminal(arrival ? s.destinationTerminal : s.originTerminal);
  if (value) return { terminal: value };
  const scheduled = knownTerminal(arrival ? stored?.to : stored?.from);
  if (scheduled && stored?.sameFlight && stored.date === extractDate(s.departureTime))
    return { terminal: scheduled };
  const recent = board?.reference;
  const other = knownTerminal(arrival ? recent?.to : recent?.from);
  if (other && recent)
    return { terminal: other, usual: true };
  if (scheduled) return { terminal: scheduled, usual: true };
}
