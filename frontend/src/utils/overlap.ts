import { regions } from '../data/regions';
import type { FlightSearchRequest } from '../types/flight';
import { cityOf } from './places';

export const busy = new Set(regions.flatMap((r) => r.main));
export const airportsPerSearch = 10;

export function sharesAirport({ origin = '', destination = '' }: Pick<FlightSearchRequest, 'origin' | 'destination'>) {
  const start = new Set(origin.split(','));
  return destination.split(',').some((c) => start.has(c));
}

export function overlaps({ origin = '', destination = '' }: Pick<FlightSearchRequest, 'origin' | 'destination'>) {
  const cities = new Set(origin.split(',').map(cityOf));
  return destination.split(',').some((c) => cities.has(cityOf(c)));
}

// Fill unused places with quieter airports, up to ten in all and five busy ones.
function groups(codes: string[]) {
  const popular = codes.filter((c) => busy.has(c));
  const rest = codes.filter((c) => !busy.has(c));
  const result: string[][] = [];
  while (popular.length || rest.length) {
    const group = popular.splice(0, airportsPerSearch / 2);
    result.push(group.concat(rest.splice(0, airportsPerSearch - group.length)));
  }
  return result;
}

function byCity(list: string) {
  const map = new Map<string, string[]>();
  for (const code of list.split(',')) {
    const city = cityOf(code);
    map.set(city, [...(map.get(city) ?? []), code]);
  }
  return map;
}

/** Exact partition of the allowed pairs. Only shared cities need special handling. */
export function splitOverlap(request: FlightSearchRequest): FlightSearchRequest[] {
  // Plan the larger side first, then transpose. A nested area can use the same
  // partition in either direction, even if the two lists order cities differently.
  if (request.origin!.length < request.destination!.length) {
    return splitOverlap({ ...request, origin: request.destination, destination: request.origin })
      .map((part) => ({ ...part, origin: part.destination, destination: part.origin }));
  }
  const from = byCity(request.origin!);
  const to = byCity(request.destination!);
  const shared = [...from.keys()].filter((city) => to.has(city));
  // Space major hubs out so they do not repeatedly force an extra batch.
  const stride = Math.ceil(Math.sqrt(shared.length));
  const ring = shared.map((_, i) => i).sort((a, b) => a % stride - b % stride);
  const ordered: string[] = [];
  // Above budget, keep hubs together so a single batch covers more of them.
  shared.forEach((city, i) => { ordered[shared.length > searchBudget ? i : ring[i]] = city; });
  const pairs = (a: string[], b: string[]) => {
    const targets = groups(b);
    return groups(a).flatMap((start) => targets.map((end) => ({
      ...request, origin: start.join(), destination: end.join(),
    })));
  };
  const outside = [
    ...pairs([...from].flatMap(([c, codes]) => to.has(c) ? [] : codes), [...to.values()].flat()),
    ...pairs(shared.flatMap((c) => from.get(c)!), [...to].flatMap(([c, codes]) => from.has(c) ? [] : codes)),
  ];
  // Put the shared cities on a ring of W*H+1 positions (pad with empty positions).
  // From offsets 0..W-1 to W,2W,...,HW the distances kW-j are exactly 1..WH.
  // Rotating once around the ring therefore covers every ordered pair just once.
  // Try different widths because cities can have several airports.
  let best: FlightSearchRequest[] | undefined;
  const widths = Array.from({ length: Math.min(airportsPerSearch, shared.length - 1) }, (_, i) => i + 1);
  for (const w of widths.sort((a, b) => Math.abs(a - stride) - Math.abs(b - stride))) {
    const h = Math.ceil((shared.length - 1) / w);
    const size = w * h + 1;
    const parts: FlightSearchRequest[] = [];
    for (let i = 0; i < size; i++) {
      const city = (offset: number) => ordered[(i + offset) % size];
      const a = Array.from({ length: w }, (_, j) => from.get(city(j)) ?? []).flat();
      const b = Array.from({ length: h }, (_, k) => to.get(city((k + 1) * w)) ?? []).flat();
      parts.push(...pairs(a, b));
    }
    if (!best || parts.length < best.length) best = parts;
    if (best.length === shared.length) break;
  }
  const all = [...outside, ...(best ?? [])];
  // When the budget is too small, cover as many routes as possible first.
  const count = (part: FlightSearchRequest) =>
    part.origin!.split(',').length * part.destination!.split(',').length;
  return all.length <= searchBudget ? all : all.sort((a, b) => count(b) - count(a));
}

export const searchBudget = 60;

export function routePairs(part: FlightSearchRequest) {
  const to = part.destination!.split(',');
  return part.origin!.split(',').flatMap((a) => to.map((b) => a + b));
}

/** Group only missing pairs sharing exactly the same targets. Each step strictly shrinks the origin list. */
export function followUps(part: FlightSearchRequest, missing: Set<string>) {
  const from = part.origin!.split(',');
  const to = part.destination!.split(',');
  if (from.length === 1) return [];
  const grouped = new Map<string, string[]>();
  for (const a of from) {
    const targets = to.filter((b) => missing.has(a + b)).join();
    if (targets) grouped.set(targets, [...(grouped.get(targets) ?? []), a]);
  }
  return [...grouped].flatMap(([destination, sources]) => {
    const mid = Math.ceil(sources.length / 2);
    const smaller = sources.length === from.length ? [sources.slice(0, mid), sources.slice(mid)] : [sources];
    return smaller.map((codes) => ({ ...part, origin: codes.join(), destination }));
  });
}
