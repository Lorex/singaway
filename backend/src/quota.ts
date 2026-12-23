import { config } from './config.js';

export interface Quota {
  id: 'serpapi' | 'aviationstack';
  label: string;
  /** Missing when the provider did not answer. */
  remaining?: number;
  total?: number;
  /** Date on which the plan starts a new period, when the provider tells. */
  renews?: string;
}

let aviationStack: Pick<Quota, 'remaining' | 'total'> | undefined;

/** Every AviationStack answer carries the quota, so reading it costs nothing extra. */
export function noteQuota(headers: Headers) {
  const [total, remaining] = ['x-quota-limit', 'x-quota-remaining'].map((name) =>
    Number(headers.get(name) ?? NaN),
  );
  if (total > 0 && remaining >= 0) aviationStack = { remaining, total };
}

export function noteQuotaUsedUp() {
  if (aviationStack) aviationStack = { ...aviationStack, remaining: 0 };
}

/** The account page of SerpApi is free of charge. */
export function parseSerpApiAccount(body: unknown): Pick<Quota, 'remaining' | 'total' | 'renews'> {
  const account = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const count = (name: string) =>
    typeof account[name] === 'number' && account[name] >= 0 ? account[name] : undefined;
  const remaining = count('total_searches_left');
  const plan = count('searches_per_month');
  if (remaining === undefined || !plan) return {};
  const renews = account.plan_renewal_date;
  return {
    remaining,
    total: Math.max(plan + (count('extra_credits') ?? 0), remaining),
    ...(typeof renews === 'string' && { renews }),
  };
}

const request = (url: URL) =>
  fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'error' });

async function serpApi(key: string) {
  const url = new URL('https://serpapi.com/account');
  url.searchParams.set('api_key', key);
  const res = await request(url);
  return res.ok ? parseSerpApiAccount(await res.json()) : {};
}

async function flights(key: string) {
  // Only after a restart, before any schedule was asked for.
  if (!aviationStack) {
    const url = new URL('https://api.aviationstack.com/v1/flights');
    url.searchParams.set('limit', '1');
    url.searchParams.set('access_key', key);
    noteQuota((await request(url)).headers);
  }
  return aviationStack ?? {};
}

/** Remaining requests of every provider with a key. */
export function quotas(): Promise<Quota[]> {
  const sources = [
    { id: 'serpapi', label: 'SerpApi', key: config.serpApiKey, read: serpApi },
    { id: 'aviationstack', label: 'AviationStack', key: config.aviationStackKey, read: flights },
  ] as const;
  return Promise.all(
    sources
      .filter(({ key }) => key)
      .map(async ({ id, label, key, read }) => ({ id, label, ...(await read(key).catch(() => ({}))) })),
  );
}
