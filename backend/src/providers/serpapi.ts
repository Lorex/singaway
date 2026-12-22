import {
  type BookingOption,
  type BookingOptionsParams,
  type BookingOptionsResponse,
  type CabinClass,
  type CarbonEmissions,
  type FlightOffer,
  type FlightSearchParams,
  type FlightSearchResponse,
  type FlightSegment,
  type Layover,
  type PriceInsights,
  ProviderError,
} from './types.js';

const SERPAPI_ENDPOINT = 'https://serpapi.com/search.json';

const TRAVEL_CLASS_MAP: Record<CabinClass, string> = {
  economy: '1',
  premium_economy: '2',
  business: '3',
  first: '4',
};

interface RawAirport {
  id?: string;
  name?: string;
  time?: string;
}

interface RawFlightSegment {
  departure_airport?: RawAirport;
  arrival_airport?: RawAirport;
  duration?: number;
  airplane?: string;
  airline?: string;
  airline_logo?: string;
  travel_class?: string;
  flight_number?: string;
  legroom?: string;
  extensions?: string[];
}

interface RawLayover {
  duration?: number;
  name?: string;
  id?: string;
  overnight?: boolean;
}

interface RawCarbonEmissions {
  this_flight?: number;
  typical_for_route?: number;
  difference_percent?: number;
}

interface RawFlightItem {
  flights?: RawFlightSegment[];
  layovers?: RawLayover[];
  total_duration?: number;
  carbon_emissions?: RawCarbonEmissions;
  price?: number;
  airline_logo?: string;
  extensions?: string[];
  departure_token?: string;
  booking_token?: string;
}

interface RawPriceInsights {
  lowest_price?: number;
  price_level?: string;
  typical_price_range?: [number, number];
}

export interface RawSerpApiSearchResponse {
  error?: string;
  search_metadata?: {
    id?: string;
    google_flights_url?: string;
  };
  price_insights?: RawPriceInsights;
  best_flights?: RawFlightItem[];
  other_flights?: RawFlightItem[];
}

interface RawBookingLeg {
  book_with?: string;
  airline?: boolean;
  price?: number;
  baggage_prices?: string[];
  booking_request?: {
    url?: string;
    post_data?: string;
  };
}

interface RawBookingOptionItem {
  separate_tickets?: boolean;
  together?: RawBookingLeg;
  departing?: RawBookingLeg;
  returning?: RawBookingLeg;
  book_with?: string;
  airline?: boolean;
  price?: number;
  baggage_prices?: string[];
  booking_request?: {
    url?: string;
    post_data?: string;
  };
}

export interface RawSerpApiBookingOptionsResponse {
  error?: string;
  search_metadata?: {
    google_flights_url?: string;
  };
  booking_options?: RawBookingOptionItem[];
}

function normalizePrice(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeCarbon(raw?: RawCarbonEmissions): CarbonEmissions | null {
  if (
    !raw ||
    typeof raw.this_flight !== 'number' ||
    typeof raw.typical_for_route !== 'number'
  ) {
    return null;
  }

  return {
    thisFlightKg: Math.round(raw.this_flight / 1000),
    typicalKg: Math.round(raw.typical_for_route / 1000),
    differencePercent:
      typeof raw.difference_percent === 'number' ? raw.difference_percent : 0,
  };
}

function normalizePriceInsights(raw?: RawPriceInsights): PriceInsights | null {
  if (!raw) {
    return null;
  }

  const level = raw.price_level?.toLowerCase();
  const priceLevel: PriceInsights['priceLevel'] =
    level === 'low' || level === 'typical' || level === 'high' ? level : null;

  const range =
    Array.isArray(raw.typical_price_range) &&
    raw.typical_price_range.length === 2 &&
    typeof raw.typical_price_range[0] === 'number' &&
    typeof raw.typical_price_range[1] === 'number'
      ? ([raw.typical_price_range[0], raw.typical_price_range[1]] as [number, number])
      : null;

  return {
    lowestPrice: normalizePrice(raw.lowest_price),
    priceLevel,
    typicalPriceRange: range,
  };
}

function normalizeFlightItem(
  item: RawFlightItem,
  isBest: boolean,
  index: number,
  params: FlightSearchParams,
  googleFlightsUrl: string | null,
): FlightOffer {
  const segments: FlightSegment[] = (item.flights ?? []).map((seg) => ({
    airline: seg.airline ?? '未知航空',
    airlineLogo: seg.airline_logo,
    flightNumber: seg.flight_number ?? '',
    airplane: seg.airplane,
    travelClass: seg.travel_class,
    originCode: seg.departure_airport?.id ?? params.origin,
    originName: seg.departure_airport?.name ?? '',
    departureTime: seg.departure_airport?.time ?? '',
    destinationCode: seg.arrival_airport?.id ?? params.destination,
    destinationName: seg.arrival_airport?.name ?? '',
    arrivalTime: seg.arrival_airport?.time ?? '',
    durationMinutes: typeof seg.duration === 'number' ? seg.duration : 0,
    legroom: seg.legroom,
    extensions: Array.isArray(seg.extensions) ? seg.extensions : [],
  }));

  const layovers: Layover[] = (item.layovers ?? []).map((lay) => ({
    airportCode: lay.id ?? '',
    airportName: lay.name ?? '',
    durationMinutes: typeof lay.duration === 'number' ? lay.duration : 0,
    overnight: Boolean(lay.overnight),
  }));

  const airlineSet = new Set<string>();
  for (const seg of segments) {
    if (seg.airline) {
      airlineSet.add(seg.airline);
    }
  }

  const firstSeg = segments[0];
  const keyFlightNo = firstSeg?.flightNumber.replace(/\s+/g, '') || `opt${index}`;
  const depKey = firstSeg?.departureTime.replace(/\D+/g, '') || params.outboundDate.replace(/-/g, '');
  const groupPrefix = isBest ? 'best' : 'other';

  const totalDuration =
    typeof item.total_duration === 'number'
      ? item.total_duration
      : segments.reduce((sum, s) => sum + s.durationMinutes, 0) +
        layovers.reduce((sum, l) => sum + l.durationMinutes, 0);

  return {
    id: `serpapi_${groupPrefix}_${index}_${keyFlightNo}_${depKey}`,
    provider: 'serpapi',
    isBest,
    price: normalizePrice(item.price),
    currency: params.currency,
    totalDurationMinutes: totalDuration,
    stops: Math.max(0, segments.length - 1),
    airlines: Array.from(airlineSet),
    airlineLogo: item.airline_logo ?? firstSeg?.airlineLogo ?? null,
    segments,
    layovers,
    carbonEmissions: normalizeCarbon(item.carbon_emissions),
    extensions: Array.isArray(item.extensions) ? item.extensions : [],
    departureToken: item.departure_token ?? null,
    bookingToken: item.booking_token ?? null,
    bookingUrl: googleFlightsUrl,
  };
}

export function parseSerpApiSearchResponse(
  raw: RawSerpApiSearchResponse,
  params: FlightSearchParams,
): FlightSearchResponse {
  const googleFlightsUrl = raw.search_metadata?.google_flights_url ?? null;
  const step: 'outbound' | 'return' = params.departureToken ? 'return' : 'outbound';
  const fetchedAt = new Date().toISOString();

  if (raw.error) {
    if (/hasn't returned any results|no results/i.test(raw.error)) {
      return {
        meta: {
          provider: 'serpapi',
          cached: false,
          fetchedAt,
          currency: params.currency,
          tripType: params.tripType,
          step,
          googleFlightsUrl,
          notice: '查無符合條件的航班，請調整日期或鄰近機場再試。',
        },
        priceInsights: normalizePriceInsights(raw.price_insights),
        offers: [],
      };
    }

    throw mapSerpApiError(raw.error);
  }

  const bestOffers = (raw.best_flights ?? []).map((item, idx) =>
    normalizeFlightItem(item, true, idx, params, googleFlightsUrl),
  );
  const otherOffers = (raw.other_flights ?? []).map((item, idx) =>
    normalizeFlightItem(item, false, idx, params, googleFlightsUrl),
  );

  const offers = [...bestOffers, ...otherOffers];

  return {
    meta: {
      provider: 'serpapi',
      cached: false,
      fetchedAt,
      currency: params.currency,
      tripType: params.tripType,
      step,
      googleFlightsUrl,
      notice:
        offers.length === 0
          ? '查無符合條件的航班，請調整日期或鄰近機場再試。'
          : undefined,
    },
    priceInsights: normalizePriceInsights(raw.price_insights),
    offers,
  };
}

function normalizeBaggageList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

export function parseSerpApiBookingOptionsResponse(
  raw: RawSerpApiBookingOptionsResponse,
  currency: string,
): BookingOptionsResponse {
  const googleFlightsUrl = raw.search_metadata?.google_flights_url ?? null;
  const fetchedAt = new Date().toISOString();

  if (raw.error) {
    if (/hasn't returned any results|no results/i.test(raw.error)) {
      return {
        meta: {
          provider: 'serpapi',
          cached: false,
          fetchedAt,
          currency,
          googleFlightsUrl,
        },
        options: [],
      };
    }

    throw mapSerpApiError(raw.error);
  }

  const options: BookingOption[] = [];

  for (const item of raw.booking_options ?? []) {
    if (item.together) {
      options.push({
        bookWith: item.together.book_with ?? '未知平台',
        isAirline: Boolean(item.together.airline),
        price: normalizePrice(item.together.price),
        currency,
        baggagePrices: normalizeBaggageList(item.together.baggage_prices),
        separateTickets: false,
        bookingUrl: item.together.booking_request?.url ?? googleFlightsUrl,
        postData: item.together.booking_request?.post_data ?? null,
      });
      continue;
    }

    if (item.departing || item.returning) {
      const dep = item.departing;
      const ret = item.returning;
      const names = [dep?.book_with, ret?.book_with].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0,
      );
      const uniqueNames = Array.from(new Set(names));
      const depPrice = normalizePrice(dep?.price);
      const retPrice = normalizePrice(ret?.price);
      const totalPrice =
        depPrice !== null && retPrice !== null
          ? depPrice + retPrice
          : depPrice ?? retPrice;
      const baggage = Array.from(
        new Set([
          ...normalizeBaggageList(dep?.baggage_prices),
          ...normalizeBaggageList(ret?.baggage_prices),
        ]),
      );

      options.push({
        bookWith: uniqueNames.join(' + ') || '分開開票',
        isAirline: Boolean(dep?.airline && (!ret || ret.airline)),
        price: totalPrice,
        currency,
        baggagePrices: baggage,
        separateTickets: true,
        bookingUrl: dep?.booking_request?.url ?? ret?.booking_request?.url ?? googleFlightsUrl,
        postData: dep?.booking_request?.post_data ?? ret?.booking_request?.post_data ?? null,
      });
      continue;
    }

    if (item.book_with) {
      options.push({
        bookWith: item.book_with,
        isAirline: Boolean(item.airline),
        price: normalizePrice(item.price),
        currency,
        baggagePrices: normalizeBaggageList(item.baggage_prices),
        separateTickets: Boolean(item.separate_tickets),
        bookingUrl: item.booking_request?.url ?? googleFlightsUrl,
        postData: item.booking_request?.post_data ?? null,
      });
    }
  }

  options.sort((a, b) => {
    if (a.price === null && b.price === null) return 0;
    if (a.price === null) return 1;
    if (b.price === null) return -1;
    return a.price - b.price;
  });

  return {
    meta: {
      provider: 'serpapi',
      cached: false,
      fetchedAt,
      currency,
      googleFlightsUrl,
    },
    options,
  };
}

function mapSerpApiError(message: string): ProviderError {
  if (/invalid api key/i.test(message)) {
    return new ProviderError('SerpApi API Key 無效，請檢查 .env 中的 SERPAPI_KEY。', 401, 'INVALID_API_KEY');
  }
  if (/run out of searches|quota|rate limit/i.test(message)) {
    return new ProviderError('SerpApi 查詢額度已用盡，請先切換至 Mock 模擬模式。', 429, 'QUOTA_EXCEEDED');
  }
  return new ProviderError(`SerpApi 查詢失敗：${message}`, 502, 'SERPAPI_ERROR');
}

async function fetchSerpApiJson<T>(url: URL): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(25000),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : '網路連線異常';
    throw new ProviderError(`無法連線至 SerpApi：${detail}`, 502, 'NETWORK_ERROR');
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new ProviderError(`SerpApi 回傳非 JSON 格式（HTTP ${res.status}）`, 502, 'INVALID_RESPONSE');
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `HTTP ${res.status}`;
    throw mapSerpApiError(errMsg);
  }

  return data as T;
}

export async function searchSerpApiFlights(
  params: FlightSearchParams,
  apiKey: string,
): Promise<FlightSearchResponse> {
  if (!apiKey) {
    throw new ProviderError('尚未設定 SERPAPI_KEY，請於根目錄 .env 填入後重啟後端。', 400, 'MISSING_API_KEY');
  }

  const url = new URL(SERPAPI_ENDPOINT);
  url.searchParams.set('engine', 'google_flights');
  url.searchParams.set('departure_id', params.origin);
  url.searchParams.set('arrival_id', params.destination);
  url.searchParams.set('outbound_date', params.outboundDate);
  url.searchParams.set('type', params.tripType === 'round_trip' ? '1' : '2');
  if (params.tripType === 'round_trip' && params.returnDate) {
    url.searchParams.set('return_date', params.returnDate);
  }
  url.searchParams.set('adults', String(params.adults));
  url.searchParams.set('travel_class', TRAVEL_CLASS_MAP[params.cabinClass]);
  url.searchParams.set('currency', params.currency);
  url.searchParams.set('hl', 'zh-tw');
  url.searchParams.set('gl', 'tw');
  if (params.departureToken) {
    url.searchParams.set('departure_token', params.departureToken);
  }
  url.searchParams.set('api_key', apiKey);

  const raw = await fetchSerpApiJson<RawSerpApiSearchResponse>(url);
  return parseSerpApiSearchResponse(raw, params);
}

export async function fetchSerpApiBookingOptions(
  params: BookingOptionsParams,
  apiKey: string,
): Promise<BookingOptionsResponse> {
  if (!apiKey) {
    throw new ProviderError('尚未設定 SERPAPI_KEY，請於根目錄 .env 填入後重啟後端。', 400, 'MISSING_API_KEY');
  }

  const url = new URL(SERPAPI_ENDPOINT);
  url.searchParams.set('engine', 'google_flights');
  url.searchParams.set('booking_token', params.bookingToken);
  url.searchParams.set('departure_id', params.origin);
  url.searchParams.set('arrival_id', params.destination);
  url.searchParams.set('outbound_date', params.outboundDate);
  url.searchParams.set('type', params.tripType === 'round_trip' ? '1' : '2');
  if (params.tripType === 'round_trip' && params.returnDate) {
    url.searchParams.set('return_date', params.returnDate);
  }
  url.searchParams.set('adults', String(params.adults));
  url.searchParams.set('travel_class', TRAVEL_CLASS_MAP[params.cabinClass]);
  url.searchParams.set('currency', params.currency);
  url.searchParams.set('hl', 'zh-tw');
  url.searchParams.set('gl', 'tw');
  url.searchParams.set('api_key', apiKey);

  const raw = await fetchSerpApiJson<RawSerpApiBookingOptionsResponse>(url);
  return parseSerpApiBookingOptionsResponse(raw, params.currency);
}
