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
  unknown: '狀態 N/A',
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

// Only apply airport guidance to known airlines. An unknown designator may be
// a marketing number for a flight operated from another terminal.
const kansai: Record<string, string> = {
  MM: '2',
  '7C': '2',
  '9C': '2',
  AK: '1',
  D7: '1',
  GK: '1',
  VZ: '1',
  IT: '1',
  CI: '1',
  JX: '1',
  BR: '1',
  JL: '1',
  NH: '1',
  CX: '1',
  TR: '1',
  SQ: '1',
  KE: '1',
  OZ: '1',
};
const japanRoutes = new Set([
  'KIX',
  'NRT',
  'FUK',
  'OKA',
  'CTS',
  'SDJ',
  'KMJ',
  'NGO',
  'HKD',
  'UKB',
  'SHI',
]);
const jetstar: Record<string, string> = { TPE: '1', NRT: '3', HKG: '1', NGO: '1' };
const narita: Record<string, [string, string]> = {
  CI: ['2', 'cal'],
  BR: ['1', 'eva'],
  MM: ['1', 'apj'],
  TR: ['1', 'tgw'],
  JX: ['2', 'sjx'],
  IT: ['2', 'ttw'],
  JL: ['2', 'jal'],
  NH: ['1', 'ana'],
  CX: ['2', 'cpa'],
};
export function terminalReference(s: FlightSegment, arrival: boolean) {
  const airport = arrival ? s.destinationCode : s.originCode;
  const carrier = s.flightNumber.trim().slice(0, 2).toUpperCase();
  if (airport === 'KIX' && kansai[carrier]) {
    return {
      terminal: kansai[carrier],
      url: 'https://www.kansai-airport.or.jp/en/flight/airlines',
    };
  }
  if (carrier === 'GK' && jetstar[airport])
    return {
      terminal: jetstar[airport],
      url: 'https://www.jetstar.com/jp/en/help/airports-and-terminals',
    };
  if (airport === 'NRT' && narita[carrier]) {
    const [terminal, id] = narita[carrier];
    return { terminal, url: 'https://www.narita-airport.jp/en/flight/airline-search/' + id + '/' };
  }
  if (airport === 'TPE') {
    const otherAirport = arrival ? s.originCode : s.destinationCode;
    if (japanRoutes.has(otherAirport)) {
      if (carrier === 'JX')
        return {
          terminal: '1',
          url: 'https://www.starlux-airlines.com/zh-TW/check-in-fly/travel-information/airport-and-transportation',
        };
      if (carrier === 'CI')
        return {
          terminal: '2',
          url: 'https://www.china-airlines.com/us/zh/prepare-for-the-fly/information/airport-and-vip-lounge.html',
        };
    }
    const terminal = ['LJ', 'MM', 'TR', 'IT', 'CX', 'AK', 'VZ'].includes(carrier)
      ? '1'
      : ['BR', 'JL', 'SQ'].includes(carrier)
        ? '2'
        : undefined;
    if (terminal) return { terminal, url: 'https://web.taoyuan-airport.com/airlines' };
  }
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
): { terminal: string; url?: string; date?: string } | undefined {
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
    return { terminal: other, url: 'https://aviationstack.com/', date: recent.date };
  if (scheduled && stored)
    return { terminal: scheduled, url: 'https://aviationstack.com/', date: stored.date };
  return terminalReference(s, arrival);
}
