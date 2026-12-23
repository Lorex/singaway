import type {
  Airport,
  CabinClass,
  SpecialBaggage,
  ProviderId,
  BookingOptionsResponse,
  BookingRequest,
  FlightSearchRequest,
  FlightSegment,
  FlightSearchResponse,
  ProviderStatusResponse,
} from '../types/flight';

import { normalizeFlight, type KnownTerminals } from '../utils/operations';
import { extractDate } from '../utils/format';
import type { Quota } from '../utils/quota';

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string | { message?: string } };
    const message = typeof data?.error === 'string' ? data.error : data?.error?.message;
    if (typeof message === 'string' && message.trim()) return message;
  } catch {
    // ignore JSON parse failure
  }
  return `請求失敗（HTTP ${res.status}）`;
}

export async function fetchProviderStatus(signal?: AbortSignal): Promise<ProviderStatusResponse> {
  const res = await fetch('/api/v1/providers/status', {
    cache: 'no-store',
    signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(5000)]),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as ProviderStatusResponse;
}

export async function fetchQuotas(): Promise<Quota[]> {
  const res = await fetch('/api/v1/providers/quota', { cache: 'no-store' });
  if (!res.ok) throw new Error(await parseErrorMessage(res));
  return ((await res.json()) as { quotas: Quota[] }).quotas;
}

export async function fetchAirports(query: string): Promise<Airport[]> {
  const params = new URLSearchParams({ q: query });
  const res = await fetch(`/api/v1/airports?${params.toString()}`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  const data = (await res.json()) as { airports: Airport[] };
  return data.airports;
}

/** Resolves to null when the airline has no entry. */
export async function fetchSpecialBaggage(
  query: { carrier: string; origin: string; destination: string; cabin: CabinClass },
  signal?: AbortSignal,
): Promise<SpecialBaggage | null> {
  const res = await fetch('/api/v1/baggage/special?' + new URLSearchParams(query), { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(await parseErrorMessage(res));
  return (await res.json()) as SpecialBaggage;
}

export interface AirportPosition {
  code: string;
  lat: number;
  lon: number;
  countryZh: string;
  /** 3 for large airports, 1 for small ones. */
  size: number;
}

/** Every airport with its position, the best known first. */
export async function fetchAirportPositions(signal: AbortSignal): Promise<AirportPosition[]> {
  const res = await fetch('/api/v1/airports/map', { signal });
  if (!res.ok) throw new Error(await parseErrorMessage(res));
  return ((await res.json()) as { airports: AirportPosition[] }).airports;
}

// Area batches, single-ticket comparisons and requests still finishing after navigation
// share the same six slots. Transfer a released slot directly to the next waiter.
export const searchConcurrency = 6;
let freeSlots = searchConcurrency;
const waiters: (() => void)[] = [];

export async function searchFlights(payload: FlightSearchRequest): Promise<FlightSearchResponse> {
  if (freeSlots) freeSlots--;
  else await new Promise<void>((resolve) => waiters.push(resolve));
  try {
    return await fetchFlights(payload);
  } finally {
    const next = waiters.shift();
    if (next) next();
    else freeSlots++;
  }
}

async function fetchFlights(payload: FlightSearchRequest): Promise<FlightSearchResponse> {
  const res = await fetch('/api/v1/flights/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as FlightSearchResponse;
}

export async function fetchBookingOptions(
  payload: BookingRequest,
): Promise<BookingOptionsResponse> {
  const res = await fetch('/api/v1/flights/booking-options', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return (await res.json()) as BookingOptionsResponse;
}

export async function fetchTerminals(
  segments: FlightSegment[],
  refresh: boolean,
  signal: AbortSignal,
): Promise<{ terminals: (KnownTerminals | null)[]; error?: string; retryAfter?: number }> {
  const res = await fetch('/api/v1/flights/terminals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      refresh,
      flights: segments.map((s) => ({
        origin: s.originCode,
        destination: s.destinationCode,
        date: extractDate(s.departureTime),
        flightNumber: normalizeFlight(s.flightNumber),
      })),
    }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res));
  return await res.json();
}

export async function saveFlightStar(provider: ProviderId, starKey: string, starred: boolean) {
  const res = await fetch('/api/v1/flights/star', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, starKey, starred }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res));
}
