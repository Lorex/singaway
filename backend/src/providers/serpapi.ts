import {
  type BookingOption,
  type BookingTicket,
  type BookingOptionsParams,
  type BookingOptionsResponse,
  type CabinClass,
  type CarbonEmissions,
  type FlightOffer,
  type FlightSearchParams,
  type FlightSearchResponse,
  type FlightSegment,
  type Layover,
  type MultiCityLeg,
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
  plane_and_crew_by?: string;
}

interface RawLayover {
  duration?: number;
  name?: string;
  id?: string;
  overnight?: boolean;
}

interface RawCarbonEmissions {
  this_flight?: number;
  typical_for_this_route?: number;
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
  option_title?: string;
  extensions?: string[];
  airline_logos?: string[];
  marketed_as?: string[];
  local_prices?: { currency?: string; price?: number }[];
  booking_phone?: string;
  estimated_phone_service_fee?: number;
  book_with?: string;
  airline?: boolean;
  price?: number;
  baggage_prices?: string[];
  booking_request?: {
    url?: string;
    post_data?: string;
  };
}

interface RawBookingOptionItem extends RawBookingLeg {
  separate_tickets?: boolean;
  together?: RawBookingLeg;
  departing?: RawBookingLeg;
  returning?: RawBookingLeg;
  /** Separate tickets of a multi-city trip: `flight_1`, `flight_2` and so on. */
  [flight: `flight_${number}`]: RawBookingLeg | undefined;
}

/** One entry per ticket in flying order, or nothing when the option is a single ticket. */
function separateLegs(item: RawBookingOptionItem): (RawBookingLeg | undefined)[] {
  if (item.together && !item.separate_tickets) return [];
  if (item.departing || item.returning) return [item.departing, item.returning];
  const legs: RawBookingLeg[] = [];
  for (let leg = item.flight_1; leg; leg = item[`flight_${legs.length + 1}`]) legs.push(leg);
  return legs;
}

/** Without its own link or number an offer only leads to Google Flights, which quotes other sellers. */
const bookable = ({ tickets, ...option }: BookingOption): boolean =>
  (tickets ?? [option]).every((ticket) => ticket?.bookingUrl || ticket?.bookingPhone);

export interface RawSerpApiBookingOptionsResponse {
  error?: string;
  search_metadata?: {
    google_flights_url?: string;
  };
  booking_options?: RawBookingOptionItem[];
  baggage_prices?: { together?: string[]; departing?: string[]; returning?: string[] };
  price_insights?: RawPriceInsights;
}

function normalizePrice(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeCarbon(raw?: RawCarbonEmissions): CarbonEmissions | null {
  if (
    !raw ||
    typeof raw.this_flight !== 'number' ||
    typeof raw.typical_for_this_route !== 'number'
  ) {
    return null;
  }

  return {
    thisFlightKg: Math.round(raw.this_flight / 1000),
    typicalKg: Math.round(raw.typical_for_this_route / 1000),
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

function encodeMultiCityJson(legs: MultiCityLeg[]): string {
  return JSON.stringify(
    legs.map((leg) => ({
      departure_id: leg.origin,
      arrival_id: leg.destination,
      date: leg.date,
    })),
  );
}

function normalizeFlightItem(
  item: RawFlightItem,
  isBest: boolean,
  index: number,
  params: FlightSearchParams,
  legIndex: number,
  googleFlightsUrl: string | null,
): FlightOffer {
  const activeLeg = params.tripType === 'multi_city' ? params.legs?.[legIndex] : undefined;
  const fallbackOrigin =
    activeLeg?.origin ?? (params.tripType === 'round_trip' && legIndex > 0 ? params.destination : params.origin);
  const fallbackDestination =
    activeLeg?.destination ?? (params.tripType === 'round_trip' && legIndex > 0 ? params.origin : params.destination);
  // A list of airports does not tell which one this flight uses.
  const single = (codes: string) => (codes.includes(',') ? '' : codes);
  const fallbackDate = activeLeg?.date ?? params.outboundDate;

  const segments: FlightSegment[] = (item.flights ?? []).map((seg) => ({
    airline: seg.airline ?? '未知航空',
    airlineLogo: seg.airline_logo,
    operatedBy: seg.plane_and_crew_by,
    flightNumber: seg.flight_number ?? '',
    airplane: seg.airplane,
    travelClass: seg.travel_class,
    originCode: seg.departure_airport?.id ?? single(fallbackOrigin),
    originName: seg.departure_airport?.name ?? '',
    departureTime: seg.departure_airport?.time ?? '',
    destinationCode: seg.arrival_airport?.id ?? single(fallbackDestination),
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
  const depKey = firstSeg?.departureTime.replace(/\D+/g, '') || fallbackDate.replace(/-/g, '');
  const groupPrefix = isBest ? 'best' : 'other';

  const totalDuration =
    typeof item.total_duration === 'number'
      ? item.total_duration
      : segments.reduce((sum, s) => sum + s.durationMinutes, 0) +
        layovers.reduce((sum, l) => sum + l.durationMinutes, 0);

  return {
    // The route keeps the ids apart when the searches of an area are shown as one list.
    id: `serpapi_leg${legIndex}_${groupPrefix}_${index}_${keyFlightNo}_${depKey}_${firstSeg?.originCode ?? ''}${segments.at(-1)?.destinationCode ?? ''}`,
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
  const totalLegs =
    params.tripType === 'multi_city'
      ? params.legs?.length ?? 2
      : params.tripType === 'round_trip'
        ? 2
        : 1;
  const legIndex = params.legIndex ?? (params.departureToken ? 1 : 0);
  const step: 'outbound' | 'return' = legIndex > 0 ? 'return' : 'outbound';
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
          legIndex,
          totalLegs,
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
    normalizeFlightItem(item, true, idx, params, legIndex, googleFlightsUrl),
  );
  const otherOffers = (raw.other_flights ?? []).map((item, idx) =>
    normalizeFlightItem(item, false, idx, params, legIndex, googleFlightsUrl),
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
      legIndex,
      totalLegs,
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

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const strings = value.filter((item): item is string => typeof item === 'string');
  return [...new Set(strings.map((item) => item.trim()).filter(Boolean))];
}

function normalizeTicket(leg: RawBookingLeg, currency: string): BookingTicket {
  const link = leg.booking_request;
  return {
    bookWith: leg.book_with?.trim() || 'N/A',
    isAirline: Boolean(leg.airline),
    price: normalizePrice(leg.price),
    currency,
    optionTitle: leg.option_title?.trim() || undefined,
    baggagePrices: textList(leg.baggage_prices),
    extensions: textList(leg.extensions),
    marketedAs: textList(leg.marketed_as),
    logos: textList(leg.airline_logos),
    localPrices: Array.isArray(leg.local_prices)
      ? leg.local_prices.flatMap((item) => {
          const price = normalizePrice(item?.price);
          return item?.currency && price !== null ? [{ currency: item.currency, price }] : [];
        })
      : [],
    bookingPhone: leg.booking_phone?.trim() || undefined,
    estimatedPhoneServiceFee: normalizePrice(leg.estimated_phone_service_fee),
    bookingUrl: link?.url || null,
    postData: link?.url ? link.post_data ?? null : null,
  };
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
    const legs = separateLegs(item);
    const whole = normalizeTicket(item.together ?? item, currency);
    if (!legs.length) {
      options.push({ ...whole, separateTickets: Boolean(item.separate_tickets) });
      continue;
    }
    const tickets = legs.map((leg) => (leg ? normalizeTicket(leg, currency) : null));
    const prices = tickets.map((ticket) => ticket?.price ?? null);
    options.push({
      ...whole,
      bookWith: [...new Set(tickets.flatMap((ticket) => ticket?.bookWith ?? []))].join(' + '),
      isAirline: tickets.every((ticket) => ticket?.isAirline),
      // A single ticket price cannot stand in for the entire itinerary.
      price: prices.every((price) => price !== null)
        ? prices.reduce<number>((sum, price) => sum + price!, 0)
        : whole.price,
      separateTickets: true,
      tickets,
    });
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
    baggagePolicies: {
      together: textList(raw.baggage_prices?.together),
      departing: textList(raw.baggage_prices?.departing),
      returning: textList(raw.baggage_prices?.returning),
    },
    priceInsights: normalizePriceInsights(raw.price_insights),
    options: options.filter(bookable),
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
      signal: AbortSignal.timeout(60000),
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

  if (params.tripType === 'multi_city' && params.legs && params.legs.length >= 2) {
    url.searchParams.set('type', '3');
    url.searchParams.set('multi_city_json', encodeMultiCityJson(params.legs));
  } else {
    url.searchParams.set('departure_id', params.origin);
    url.searchParams.set('arrival_id', params.destination);
    url.searchParams.set('outbound_date', params.outboundDate);
    url.searchParams.set('type', params.tripType === 'round_trip' ? '1' : '2');
    if (params.tripType === 'round_trip' && params.returnDate) {
      url.searchParams.set('return_date', params.returnDate);
    }
  }

  url.searchParams.set('adults', String(params.adults));
  url.searchParams.set('travel_class', TRAVEL_CLASS_MAP[params.cabinClass]);
  url.searchParams.set('currency', params.currency);
  url.searchParams.set('hl', 'zh-tw');
  url.searchParams.set('gl', 'tw');
  // Without this, Google leaves out most flights, and with several airports even the cheapest ones.
  url.searchParams.set('show_hidden', 'true');
  // Finds more connections between many airports. It is slower, but costs the same.
  if (/,/.test(params.origin + params.destination)) url.searchParams.set('deep_search', 'true');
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
  for (const [name, value] of bookingParameters(params)) url.searchParams.set(name, value);

  url.searchParams.set('api_key', apiKey);
  const raw = await fetchSerpApiJson<RawSerpApiBookingOptionsResponse>(url);
  return parseSerpApiBookingOptionsResponse(raw, params.currency);
}

export function bookingParameters(params: BookingOptionsParams) {
  const query = new URLSearchParams();
  if (params.selectedFlights) {
    query.set('type', params.tripType === 'round_trip' ? '1' : '2');
    query.set('selected_flights_json', JSON.stringify(params.selectedFlights));
  } else {
    if (!params.bookingToken) throw new ProviderError('缺少訂票權杖', 400, 'MISSING_TOKEN');
    query.set('booking_token', params.bookingToken);

    if (params.tripType === 'multi_city' && params.legs && params.legs.length >= 2) {
      query.set('type', '3');
      query.set('multi_city_json', encodeMultiCityJson(params.legs));
    } else {
      query.set('departure_id', params.origin);
      query.set('arrival_id', params.destination);
      query.set('outbound_date', params.outboundDate);
      query.set('type', params.tripType === 'round_trip' ? '1' : '2');
      if (params.tripType === 'round_trip' && params.returnDate) {
        query.set('return_date', params.returnDate);
      }
    }
  }
  query.set('adults', String(params.adults));
  query.set('travel_class', TRAVEL_CLASS_MAP[params.cabinClass]);
  query.set('currency', params.currency);
  query.set('hl', 'zh-tw');
  query.set('gl', 'tw');
  return query;
}
