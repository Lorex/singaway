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
  live?: {
    latitude: number;
    longitude: number;
    altitude?: number;
    speed?: number;
    updated?: string;
  };
}

export function routeKey(s: FlightSegment) {
  return [
    s.originCode,
    s.destinationCode,
    extractDate(s.departureTime),
    s.flightNumber
      .replace(/\s/g, '')
      .toUpperCase()
      .replace(/^(.{2})0+(?=\d)/, '$1'),
  ].join('/');
}

export function matchFlight(flights: Operation[], s: FlightSegment) {
  const normalize = (n?: string) =>
    n
      ?.replace(/\s/g, '')
      .toUpperCase()
      .replace(/^(.{2})0+(?=\d)/, '$1');
  const id = normalize(s.flightNumber);
  if (!id) return;
  const same = flights.filter(
    (f) =>
      f.date === extractDate(s.departureTime) &&
      f.departure.iata === s.originCode &&
      f.arrival.iata === s.destinationCode,
  );
  const direct = same.filter((f) => normalize(f.flightNumber) === id);
  const candidates = direct.length ? direct : same.filter((f) => normalize(f.codeshare) === id);
  const match =
    candidates.length === 1
      ? candidates[0]
      : candidates.find(
          (f) => extractTime(f.departure.scheduled ?? '') === extractTime(s.departureTime),
        );
  if (!match) return;
  const linked = match.codeshare && normalize(match.codeshare) !== id ? match.codeshare : undefined;
  return {
    ...match,
    codeshare: linked ?? same.find((f) => normalize(f.codeshare) === id)?.flightNumber,
  };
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
    op.codeshare && '共掛 ' + op.codeshare,
    op.registration && '機號 ' + op.registration,
    live && '位置 ' + live.latitude.toFixed(2) + ', ' + live.longitude.toFixed(2),
    live?.altitude != null && '高度 ' + Math.round(live.altitude) + ' m',
    live?.speed != null && '時速 ' + Math.round(live.speed) + ' km/h',
    live?.updated && '更新 ' + extractTime(live.updated) + ' UTC',
  ]
    .filter(Boolean)
    .join(' · ');
}

const jetstar: Record<string, string> = { TPE: '1', KIX: '1', NRT: '3', HKG: '1', NGO: '1' };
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
    const terminal = ['LJ', 'MM', 'TR', 'IT', 'CX', 'AK'].includes(carrier)
      ? '1'
      : ['BR', 'JL', 'SQ'].includes(carrier)
        ? '2'
        : undefined;
    if (terminal) return { terminal, url: 'https://web.taoyuan-airport.com/airlines' };
  }
}
