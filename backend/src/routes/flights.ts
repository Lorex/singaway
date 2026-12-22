import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { TtlCache } from '../cache/ttlCache.js';
import { searchAirports } from '../data/airports.js';
import { fetchMockBookingOptions, searchMockFlights } from '../providers/mock.js';
import { fetchSerpApiBookingOptions, searchSerpApiFlights } from '../providers/serpapi.js';
import {
  type BookingOptionsResponse,
  type FlightSearchResponse,
  ProviderError,
} from '../providers/types.js';

export const flightsRouter = Router();

const searchCache = new TtlCache<FlightSearchResponse>(config.cacheTtlSeconds);
const bookingCache = new TtlCache<BookingOptionsResponse>(config.cacheTtlSeconds);

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const airportRegex = /^[A-Za-z]{3}$/;

const flightSearchSchema = z
  .object({
    origin: z.string().trim().regex(airportRegex, '出發地須為 3 碼 IATA 機場代碼'),
    destination: z.string().trim().regex(airportRegex, '目的地須為 3 碼 IATA 機場代碼'),
    outboundDate: z.string().trim().regex(dateRegex, '出發日期格式須為 YYYY-MM-DD'),
    returnDate: z.string().trim().regex(dateRegex, '回程日期格式須為 YYYY-MM-DD').optional(),
    tripType: z.enum(['one_way', 'round_trip']).default('round_trip'),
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
    if (data.origin.toUpperCase() === data.destination.toUpperCase()) {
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

const bookingOptionsSchema = z.object({
  bookingToken: z.string().trim().min(1, '缺少 bookingToken'),
  origin: z.string().trim().regex(airportRegex, '出發地須為 3 碼 IATA 機場代碼'),
  destination: z.string().trim().regex(airportRegex, '目的地須為 3 碼 IATA 機場代碼'),
  outboundDate: z.string().trim().regex(dateRegex, '出發日期格式須為 YYYY-MM-DD'),
  returnDate: z.string().trim().regex(dateRegex, '回程日期格式須為 YYYY-MM-DD').optional(),
  tripType: z.enum(['one_way', 'round_trip']).default('one_way'),
  adults: z.number().int().min(1).max(9).default(1),
  cabinClass: z
    .enum(['economy', 'premium_economy', 'business', 'first'])
    .default('economy'),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .default('TWD'),
  provider: z.enum(['serpapi', 'mock']).optional(),
});

function combinedCacheStats() {
  const s = searchCache.stats();
  const b = bookingCache.stats();
  return {
    size: s.size + b.size,
    hits: s.hits + b.hits,
    misses: s.misses + b.misses,
    ttlSeconds: config.cacheTtlSeconds,
  };
}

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
    cache: combinedCacheStats(),
  });
});

flightsRouter.get('/airports', (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const results = searchAirports(q, 10);
  res.json({ airports: results });
});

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
  const params = {
    origin: input.origin.toUpperCase(),
    destination: input.destination.toUpperCase(),
    outboundDate: input.outboundDate,
    returnDate: input.tripType === 'round_trip' ? input.returnDate : undefined,
    tripType: input.tripType,
    adults: input.adults,
    cabinClass: input.cabinClass,
    currency: input.currency.toUpperCase(),
    provider,
    departureToken: input.departureToken,
  };

  const cacheKey = JSON.stringify([
    'search',
    params.provider,
    params.origin,
    params.destination,
    params.outboundDate,
    params.returnDate ?? '',
    params.tripType,
    params.adults,
    params.cabinClass,
    params.currency,
    params.departureToken ?? '',
  ]);

  const cached = searchCache.get(cacheKey);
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
        ? await searchSerpApiFlights(params, config.serpApiKey)
        : searchMockFlights(params);

    searchCache.set(cacheKey, result);
    res.json(result);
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
  const params = {
    bookingToken: input.bookingToken,
    origin: input.origin.toUpperCase(),
    destination: input.destination.toUpperCase(),
    outboundDate: input.outboundDate,
    returnDate: input.tripType === 'round_trip' ? input.returnDate : undefined,
    tripType: input.tripType,
    adults: input.adults,
    cabinClass: input.cabinClass,
    currency: input.currency.toUpperCase(),
    provider,
  };

  const cacheKey = JSON.stringify([
    'booking',
    params.provider,
    params.bookingToken,
    params.currency,
  ]);

  const cached = bookingCache.get(cacheKey);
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

    bookingCache.set(cacheKey, result);
    res.json(result);
  } catch (err) {
    if (err instanceof ProviderError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: '後端取得訂票平台比較時發生非預期錯誤' });
  }
});
