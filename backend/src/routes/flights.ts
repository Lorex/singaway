import { randomUUID } from 'node:crypto';
import { openAirlineTypes } from '../airlineTypes.js';
import { openBaggagePolicy } from '../baggagePolicy.js';
import { openFlightStars, rankStarredFlights, starKeyPattern } from '../flightStars.js';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { flightBoard, refreshTerminals } from '../providers/aviationstack.js';
import { terminalStore } from '../terminals.js';
import { quotas } from '../quota.js';
import { config } from '../config.js';
import { openStoredCache } from '../cache/storedCache.js';
import { airportPositions, searchAirports } from '../data/airports.js';
import { fetchMockBookingOptions, searchMockFlights } from '../providers/mock.js';
import { fetchSerpApiBookingOptions, searchSerpApiFlights } from '../providers/serpapi.js';
import {
  type CabinClass,
  type BookingOptionsResponse,
  type FlightSearchResponse,
  ProviderError,
} from '../providers/types.js';

export const flightsRouter = Router();

const cache = openStoredCache(config.cacheTtlSeconds);
let policies: ReturnType<typeof openBaggagePolicy> | undefined;
let airlineTypes: ReturnType<typeof openAirlineTypes> | undefined;

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const airportRegex = /^[A-Za-z]{3}$/;
// Google Flights finds nothing when either end has many more airports than this.
const airportListRegex = /^[A-Za-z]{3}(,[A-Za-z]{3}){0,9}$/;

const multiCityLegSchema = z.object({
  origin: z.string().trim().regex(airportRegex, '航段出發地須為 3 碼 IATA 機場代碼'),
  destination: z.string().trim().regex(airportRegex, '航段目的地須為 3 碼 IATA 機場代碼'),
  date: z.string().trim().regex(dateRegex, '航段日期格式須為 YYYY-MM-DD'),
});

const flightSearchSchema = z
  .object({
    origin: z
      .string()
      .trim()
      .regex(airportListRegex, '出發地須為 3 碼 IATA 機場代碼，多座以逗號分隔，最多 10 座')
      .optional(),
    destination: z
      .string()
      .trim()
      .regex(airportListRegex, '目的地須為 3 碼 IATA 機場代碼，多座以逗號分隔，最多 10 座')
      .optional(),
    outboundDate: z.string().trim().regex(dateRegex, '出發日期格式須為 YYYY-MM-DD').optional(),
    returnDate: z.string().trim().regex(dateRegex, '回程日期格式須為 YYYY-MM-DD').optional(),
    tripType: z.enum(['one_way', 'round_trip', 'multi_city']).default('round_trip'),
    legs: z.array(multiCityLegSchema).min(2).max(4).optional(),
    legIndex: z.number().int().min(0).max(3).optional(),
    adults: z.number().int().min(1).max(9).default(1),
    cabinClass: z
      .enum(['economy', 'premium_economy', 'business', 'first'])
      .default('economy'),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, '幣別須為 3 碼代碼')
      .default('TWD'),
    provider: z.enum(['serpapi', 'mock']).optional(),
    departureToken: z.string().trim().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.tripType === 'multi_city') {
      if (!data.legs || data.legs.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: '多航段查詢至少需要 2 個航段',
          path: ['legs'],
        });
        return;
      }
      data.legs.forEach((leg, idx) => {
        if (leg.origin.toUpperCase() === leg.destination.toUpperCase()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `第 ${idx + 1} 航段出發地與目的地不可相同`,
            path: ['legs', idx, 'destination'],
          });
        }
        if (idx > 0 && leg.date < data.legs![idx - 1].date) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `第 ${idx + 1} 航段日期不可早於前一段`,
            path: ['legs', idx, 'date'],
          });
        }
      });
      return;
    }

    if (!data.origin || !data.destination || !data.outboundDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '請提供出發地、目的地與出發日期',
      });
      return;
    }
    const from = data.origin.toUpperCase().split(',');
    if (data.destination.toUpperCase().split(',').some((code) => from.includes(code))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '出發地與目的地不可相同',
        path: ['destination'],
      });
    }
    if (data.tripType === 'round_trip') {
      if (!data.returnDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: '來回機票必須提供回程日期',
          path: ['returnDate'],
        });
      } else if (data.returnDate < data.outboundDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: '回程日期不可早於出發日期',
          path: ['returnDate'],
        });
      }
    }
  });

const pinnedLeg = z
  .array(
    z.object({
      flight_number: z.string().regex(/^[A-Z0-9]{2}\d{1,4}$/),
      departure_id: z.string().regex(/^[A-Z]{3}$/),
      arrival_id: z.string().regex(/^[A-Z]{3}$/),
      date: z.string().regex(dateRegex),
    }),
  )
  .min(1)
  .refine(
    (segments) =>
      segments.every(
        (s, i) =>
          s.departure_id !== s.arrival_id &&
          (!i || (segments[i - 1].arrival_id === s.departure_id && segments[i - 1].date <= s.date)),
      ),
    '航班機場或日期不連續',
  );

const bookingOptionsSchema = z
  .object({
    bookingToken: z.string().trim().min(1).optional(),
    selectedFlights: z.object({ outbound: pinnedLeg, return: pinnedLeg.optional() }).optional(),
    origin: z.string().trim().regex(airportRegex, '出發地須為 3 碼 IATA 機場代碼').optional(),
    destination: z.string().trim().regex(airportRegex, '目的地須為 3 碼 IATA 機場代碼').optional(),
    outboundDate: z.string().trim().regex(dateRegex, '出發日期格式須為 YYYY-MM-DD').optional(),
    returnDate: z.string().trim().regex(dateRegex, '回程日期格式須為 YYYY-MM-DD').optional(),
    tripType: z.enum(['one_way', 'round_trip', 'multi_city']).default('one_way'),
    legs: z.array(multiCityLegSchema).min(2).max(4).optional(),
    adults: z.number().int().min(1).max(9).default(1),
    cabinClass: z.enum(['economy', 'premium_economy', 'business', 'first']).default('economy'),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/)
      .default('TWD'),
    provider: z.enum(['serpapi', 'mock']).optional(),
  })
  .superRefine((data, ctx) => {
    const pinned = data.selectedFlights;
    if (!!pinned === !!data.bookingToken) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: '請提供訂票權杖或指定航班，限擇一' });
      return;
    }
    if (
      pinned &&
      (data.provider !== 'serpapi' ||
        data.tripType === 'multi_city' ||
        !!pinned.return !== (data.tripType === 'round_trip') ||
        pinned.outbound[0]?.departure_id !== data.origin ||
        pinned.outbound.at(-1)?.arrival_id !== data.destination ||
        pinned.outbound[0]?.date !== data.outboundDate ||
        (pinned.return &&
          (pinned.return[0]?.departure_id !== data.destination ||
            pinned.return.at(-1)?.arrival_id !== data.origin ||
            pinned.return[0]?.date !== data.returnDate ||
            pinned.return[0]?.date < (pinned.outbound.at(-1)?.date ?? ''))))
    ) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: '指定航班與行程不符' });
      return;
    }
    if (data.tripType === 'multi_city') {
      if (!data.legs || data.legs.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: '多航段訂票比較缺少航段資訊',
          path: ['legs'],
        });
      }
      return;
    }
    if (!data.origin || !data.destination || !data.outboundDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '請提供出發地、目的地與出發日期',
      });
    }
  });

flightsRouter.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

flightsRouter.get('/providers/status', (_req: Request, res: Response) => {
  const hasSerpApiKey = Boolean(config.serpApiKey);
  res.json({
    defaultProvider: hasSerpApiKey ? 'serpapi' : 'mock',
    providers: {
      serpapi: {
        configured: hasSerpApiKey,
        label: 'SerpApi (Google Flights)',
      },
      mock: {
        configured: true,
        label: 'Mock 模擬資料',
      },
    },
    cache: cache.stats(),
  });
});

flightsRouter.get('/providers/quota', async (_req, res) => {
  res.json({ quotas: await quotas() });
});

flightsRouter.get('/airports', (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const results = searchAirports(q, 20);
  res.json({ airports: results });
});

const specialBaggageSchema = z.object({
  carrier: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2}$/),
  origin: z.string().trim().toUpperCase().regex(airportRegex),
  destination: z.string().trim().toUpperCase().regex(airportRegex),
  cabin: z.enum(['economy', 'premium_economy', 'business', 'first']),
});

flightsRouter.get('/baggage/special', (req, res) => {
  const query = specialBaggageSchema.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: '請提供航空公司、起訖機場與艙等' });
    return;
  }
  const { carrier, origin, destination, cabin } = query.data;
  try {
    const store = (policies ??= openBaggagePolicy());
    const result = store.special(carrier, origin, destination, cabin);
    if (result) res.json(result);
    else res.status(404).json({ error: '尚未收錄這家航空公司的行李規定' });
  } catch {
    res.status(503).json({ error: '行李規定暫時無法讀取' });
  }
});

flightsRouter.get('/airports/map', (_req: Request, res: Response) => {
  res.json({ airports: airportPositions });
});

const terminalSchema = z.object({
  flights: z
    .array(
      z.object({
        origin: z.string().regex(/^[A-Z]{3}$/),
        destination: z.string().regex(/^[A-Z]{3}$/),
        date: z.string().regex(dateRegex),
        flightNumber: z.string().regex(/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/),
      }),
    )
    .min(1)
    .max(300),
  refresh: z.boolean().default(false),
});

// Terminals of a whole result list. Without refresh this only reads stored schedules.
flightsRouter.post('/flights/terminals', async (req, res) => {
  const input = terminalSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: '請提供起訖機場、日期及航班號' });
    return;
  }
  const { flights, refresh } = input.data;
  try {
    const store = terminalStore();
    const stale = refresh ? flights.filter((q) => !store.find(q)?.fresh) : [];
    const failure = await refreshTerminals(stale, config.aviationStackKey, store);
    res.json({
      terminals: flights.map((q) => store.find(q) ?? null),
      ...failure,
    });
  } catch {
    res.status(503).json({ error: '航廈資料暫時無法讀取' });
  }
});

flightsRouter.post('/flights/operations', async (req, res) => {
  const number = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/);
  const input = multiCityLegSchema.extend({
    flightNumber: number,
    departureTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
    marketedAs: z.array(number).max(8).optional(),
  }).safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: '請提供起訖機場、日期及航班號' });
    return;
  }
  const { origin, destination, date, flightNumber } = input.data;
  const result = await flightBoard({
    origin: origin.toUpperCase(), destination: destination.toUpperCase(), date, flightNumber,
    departureTime: input.data.departureTime, marketedAs: input.data.marketedAs,
  }, config.aviationStackKey);
  if ('error' in result) {
    res.status(result.retryAfter ? 429 : 503).json(result);
    return;
  }
  res.json(result);
});

let stars: ReturnType<typeof openFlightStars> | undefined;
function starStore() {
  return (stars ??= openFlightStars());
}

function starProfile(req: Request) {
  return req.headers.cookie?.match(/(?:^|;\s*)singaway_stars=([a-f0-9-]{36})(?:;|$)/)?.[1];
}

const starSchema = z.object({
  provider: z.enum(['mock', 'serpapi']),
  starKey: z.string().max(256).regex(starKeyPattern),
  starred: z.boolean(),
});

flightsRouter.put('/flights/star', (req, res) => {
  const parsed = starSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: '請提供有效的航班編號與星號狀態' });
    return;
  }
  const { provider, starKey, starred } = parsed.data;
  const profile = starProfile(req) ?? randomUUID();
  try {
    starStore().set(profile, provider, starKey, starred);
    res.cookie('singaway_stars', profile, {
      httpOnly: true, sameSite: 'lax', maxAge: 365 * 24 * 60 * 60 * 1000,
    });
    res.status(204).end();
  } catch {
    res.status(503).json({ error: '無法儲存星號，請稍後重試' });
  }
});

function sendSearch(
  req: Request,
  res: Response,
  data: FlightSearchResponse,
  cached: boolean,
  cabin: CabinClass,
) {
  const profile = starProfile(req);
  let saved = new Set<string>();
  let starError = false;
  if (profile) {
    try {
      saved = starStore().list(profile, data.meta.provider);
    } catch {
      starError = true;
    }
  }
  const offers = rankStarredFlights(data.offers, saved);
  try {
    const types = (airlineTypes ??= openAirlineTypes());
    for (const offer of offers) offer.lowCost = types.lowCost(offer);
  } catch {
    console.warn('[SingAway] 廉航資料無法讀取，無法依廉航篩選');
  }
  if (data.meta.provider === 'serpapi') {
    try {
      const store = (policies ??= openBaggagePolicy());
      for (const offer of offers) offer.baggageGuide = store.lookup(offer, cabin);
    } catch {
      // A missing or unreadable local reference must not prevent live searches.
      console.warn('[SingAway] 行李對照表無法讀取，僅顯示供應商資料');
    }
  }
  res.set('Cache-Control', 'private, no-store').json({
    ...data,
    meta: { ...data.meta, cached, starError },
    offers,
  });
}

flightsRouter.post('/flights/search', async (req: Request, res: Response) => {
  const parsed = flightSearchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? '查詢參數格式錯誤',
      issues: parsed.error.issues,
    });
    return;
  }

  const input = parsed.data;
  const provider = input.provider ?? (config.serpApiKey ? 'serpapi' : 'mock');
  const normalizedLegs =
    input.tripType === 'multi_city' && input.legs
      ? input.legs.map((l) => ({
          origin: l.origin.toUpperCase(),
          destination: l.destination.toUpperCase(),
          date: l.date,
        }))
      : undefined;

  const params = {
    origin: (normalizedLegs?.[0]?.origin ?? input.origin ?? '').toUpperCase(),
    destination: (normalizedLegs?.[0]?.destination ?? input.destination ?? '').toUpperCase(),
    outboundDate: normalizedLegs?.[0]?.date ?? input.outboundDate ?? '',
    returnDate: input.tripType === 'round_trip' ? input.returnDate : undefined,
    tripType: input.tripType,
    legs: normalizedLegs,
    legIndex: input.legIndex ?? (input.departureToken ? 1 : 0),
    adults: input.adults,
    cabinClass: input.cabinClass,
    currency: input.currency.toUpperCase(),
    provider,
    departureToken: input.departureToken,
  };

  const cacheKey = JSON.stringify([
    'search',
    params.provider,
    params.tripType,
    params.origin,
    params.destination,
    params.outboundDate,
    params.returnDate ?? '',
    params.legs ?? [],
    params.legIndex,
    params.adults,
    params.cabinClass,
    params.currency,
    params.departureToken ?? '',
  ]);

  const cached = cache.get<FlightSearchResponse>(cacheKey);
  if (cached) {
    sendSearch(req, res, cached, true, params.cabinClass);
    return;
  }

  try {
    const result =
      params.provider === 'serpapi'
        ? await searchSerpApiFlights(params, config.serpApiKey)
        : searchMockFlights(params);

    cache.set(cacheKey, result);
    sendSearch(req, res, result, false, params.cabinClass);
  } catch (err) {
    if (err instanceof ProviderError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: '後端查詢機票時發生非預期錯誤' });
  }
});

flightsRouter.post('/flights/booking-options', async (req: Request, res: Response) => {
  const parsed = bookingOptionsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? '訂票比較參數格式錯誤',
      issues: parsed.error.issues,
    });
    return;
  }

  const input = parsed.data;
  const provider = input.provider ?? (config.serpApiKey ? 'serpapi' : 'mock');
  const normalizedLegs =
    input.tripType === 'multi_city' && input.legs
      ? input.legs.map((l) => ({
          origin: l.origin.toUpperCase(),
          destination: l.destination.toUpperCase(),
          date: l.date,
        }))
      : undefined;

  const params = {
    bookingToken: input.bookingToken,
    selectedFlights: input.selectedFlights,
    origin: (normalizedLegs?.[0]?.origin ?? input.origin ?? '').toUpperCase(),
    destination: (normalizedLegs?.[0]?.destination ?? input.destination ?? '').toUpperCase(),
    outboundDate: normalizedLegs?.[0]?.date ?? input.outboundDate ?? '',
    returnDate: input.tripType === 'round_trip' ? input.returnDate : undefined,
    tripType: input.tripType,
    legs: normalizedLegs,
    adults: input.adults,
    cabinClass: input.cabinClass,
    currency: input.currency.toUpperCase(),
    provider,
  };

  const cacheKey = JSON.stringify([
    'booking-2',
    params.provider,
    params.bookingToken,
    params.selectedFlights,
    params.tripType,
    params.origin,
    params.destination,
    params.outboundDate,
    params.returnDate,
    params.legs,
    params.adults,
    params.cabinClass,
    params.currency,
  ]);

  const cached = cache.get<BookingOptionsResponse>(cacheKey);
  if (cached) {
    res.json({
      ...cached,
      meta: {
        ...cached.meta,
        cached: true,
      },
    });
    return;
  }

  try {
    const result =
      params.provider === 'serpapi'
        ? await fetchSerpApiBookingOptions(params, config.serpApiKey)
        : fetchMockBookingOptions(params);

    cache.set(cacheKey, result);
    res.json(result);
  } catch (err) {
    if (err instanceof ProviderError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: '後端取得訂票平台比較時發生非預期錯誤' });
  }
});
