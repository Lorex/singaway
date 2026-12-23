import type {
  Airport,
  ProviderId,
  BookingOptionsResponse,
  BookingRequest,
  FlightSearchRequest,
  FlightSearchResponse,
  ProviderStatusResponse,
} from '../types/flight';

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (data?.error) {
      return data.error;
    }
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

export async function fetchAirports(query: string): Promise<Airport[]> {
  const params = new URLSearchParams({ q: query });
  const res = await fetch(`/api/v1/airports?${params.toString()}`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  const data = (await res.json()) as { airports: Airport[] };
  return data.airports;
}

export async function searchFlights(payload: FlightSearchRequest): Promise<FlightSearchResponse> {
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

export async function saveFlightStar(provider: ProviderId, starKey: string, starred: boolean) {
  const res = await fetch('/api/v1/flights/star', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, starKey, starred }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res));
}
