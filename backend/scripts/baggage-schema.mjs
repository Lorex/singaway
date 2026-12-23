// The published rules are stored with their scope (regions, exceptions) instead of
// being expanded to every country pair. Shared by the importer, the checker and tests.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const load = (name) =>
  JSON.parse(readFileSync(fileURLToPath(new URL('../data/' + name, import.meta.url)), 'utf8'));
export const countries = load('airport-countries.json');
export const regions = Object.fromEntries(
  Object.entries(load('regions.json')).map(([k, v]) => [k, v.split(' ')]),
);
const airports = new Set(Object.values(countries).flatMap((v) => v.trim().split(/\s+/)));

const place = z
  .string()
  .refine(
    (v) =>
      v === '*' ||
      Object.hasOwn(regions, v) ||
      (/^[A-Z]{2}$/.test(v) && Object.hasOwn(countries, v)) ||
      (/^[A-Z0-9]{3}$/.test(v) && airports.has(v)),
    (v) => ({ message: '未知地點 ' + v + '，須為 ISO 國碼、IATA 機場、@REGION 或 *' }),
  );
const text = (max) => z.string().trim().min(1).max(max);
const cabin = z.enum(['economy', 'premium_economy', 'business', 'first']);
const cm = z.array(z.number().positive().max(400)).length(3);
const url = z.string().url().regex(/^https?:\/\//);
const scope = {
  from: z.array(place).nonempty(),
  to: z.array(place).nonempty(),
  scope: z.enum(['international', 'domestic', 'all']).default('international'),
  except: z.array(place).nonempty().optional(),
  oneWay: z.boolean().optional(),
};
const evidence = { source: url, quote: z.string().max(400).optional() };

const checkedRule = z
  .object({
    cabin,
    families: z.array(text(80)).nonempty(),
    ...scope,
    pieces: z.number().int().nonnegative().max(10).optional(),
    kgEach: z.number().positive().max(50).optional(),
    totalKg: z.number().positive().max(120).optional(),
    // Split by booking class only. Counts towards the cabin range, never matched by name.
    rbd: z.boolean().optional(),
    maxCm: cm.optional(),
    maxLinearCm: z.number().min(80).max(400).optional(),
    notes: text(200).optional(),
    ...evidence,
  })
  .strict()
  .refine(
    (r) =>
      r.totalKg != null
        ? r.pieces !== 0 && r.kgEach == null
        : r.pieces != null && (r.pieces > 0 || r.kgEach == null),
    '計件用 pieces（可加 kgEach），計重用 totalKg（可加 pieces），無免費託運用 pieces: 0',
  );

const carryRule = z
  .object({
    cabin,
    families: z.array(text(80)).nonempty(),
    ...scope,
    pieces: z.number().int().nonnegative().max(5).optional(),
    kgEach: z.number().positive().max(40).optional(),
    totalKg: z.number().positive().max(60).optional(),
    maxCm: cm.optional(),
    maxLinearCm: z.number().min(60).max(200).optional(),
    personalPieces: z.number().int().nonnegative().max(3).optional(),
    personalKg: z.number().positive().max(20).optional(),
    personalCm: cm.optional(),
    totalIncludesPersonal: z.boolean().optional(),
    notes: text(200).optional(),
    ...evidence,
  })
  .strict()
  .refine((r) => r.totalKg == null || r.kgEach == null, '手提每件與合計限重只能擇一')
  .refine(
    (r) => ['pieces', 'kgEach', 'totalKg', 'maxCm', 'maxLinearCm'].some((k) => r[k] != null),
    '手提規則沒有任何限制',
  );

export const specialCategories = {
  infant: '嬰兒',
  child: '兒童',
  mobility: '輔具與醫療用品',
  sports: '運動器材',
  instrument: '樂器',
  extra_piece: '加購與超件',
  overweight: '超重',
  oversize: '超大',
  battery: '電池與行動電源',
  restricted: '禁限物品',
  member: '會員',
  student: '學生',
  worker: '移工與海員',
  aircraft: '機型限制',
  route: '航線例外',
  connection: '轉機與聯程',
  pet: '寵物',
  upcoming: '即將變更',
  other: '其他',
};
const special = z
  .object({
    category: z.enum(Object.keys(specialCategories)),
    cabins: z.array(cabin).nonempty().optional(),
    families: z.array(text(80)).nonempty().optional(),
    ...scope,
    scope: z.enum(['international', 'domestic', 'all']).default('all'),
    title: text(40),
    text: text(240),
    pieces: z.number().int().nonnegative().max(10).optional(),
    kg: z.number().positive().max(120).optional(),
    maxLinearCm: z.number().positive().max(500).optional(),
    fee: text(120).optional(),
    effectiveFrom: z.string().date().optional(),
    ...evidence,
  })
  .strict();

export const carrier = z
  .object({
    iata: z.string().regex(/^(?=.*[A-Z])[A-Z0-9]{2}$/),
    name: text(60),
    nameEn: text(80),
    country: z.string().regex(/^[A-Z]{2}$/).refine((c) => Object.hasOwn(countries, c)),
    website: url.optional(),
    status: z.enum(['active', 'ceased', 'suspended', 'charter', 'merged', 'unknown']),
    // Same policy as another code, e.g. an operating subsidiary of the same brand.
    follows: z.string().regex(/^[A-Z0-9]{2}$/).optional(),
    checkedOn: z.string().date(),
    sources: z.array(url).nonempty(),
    notes: text(400),
    directSaleOnly: z.boolean().optional(),
    // Only when every publicly sold allowance of the cabin is listed. Searches know the
    // cabin but never the booking class, so this is what makes a cabin minimum safe.
    familySets: z
      .array(z.object({ cabin, families: z.array(text(80)).nonempty() }).strict())
      .optional(),
    checked: z.array(checkedRule),
    carry: z.array(carryRule),
    special: z.array(special),
    gaps: z.array(text(200)).optional(),
  })
  .strict();

function rank(token, airport, country) {
  if (token === airport) return 3;
  if (token === country) return 2;
  if (regions[token]?.includes(country)) return 1;
  return token === '*' ? 0 : -1;
}
const best = (tokens, a, c) => Math.max(...tokens.map((t) => rank(t, a, c)));

/** Specificity of a rule on a route, or -1 when it does not apply. */
export function specificity(rule, from, to) {
  const domestic = from.country === to.country;
  if (rule.scope !== 'all' && domestic !== (rule.scope === 'domestic')) return -1;
  if (
    rule.except &&
    (best(rule.except, from.iata, from.country) >= 0 || best(rule.except, to.iata, to.country) >= 0)
  )
    return -1;
  const oneDirection = (a, b) => {
    const x = best(rule.from, a.iata, a.country);
    const y = best(rule.to, b.iata, b.country);
    return x < 0 || y < 0 ? -1 : x + y;
  };
  const forward = oneDirection(from, to);
  return rule.oneWay ? forward : Math.max(forward, oneDirection(to, from));
}

/** The most specific tier replaces every broader rule of the same cabin. */
export function mostSpecific(rules, from, to) {
  let top = -1;
  let found = [];
  for (const rule of rules) {
    const score = specificity(rule, from, to);
    if (score < 0 || score < top) continue;
    if (score > top) {
      top = score;
      found = [];
    }
    found.push(rule);
  }
  return found;
}

const allowance = {
  checked: ['pieces', 'kgEach', 'totalKg'],
  carry: ['pieces', 'kgEach', 'totalKg', 'maxCm', 'maxLinearCm', 'personalPieces'],
};

/** Same route, cabin and fare family must not resolve to two different allowances. */
export function conflicts(entry) {
  const issues = [];
  const codes = Object.keys(countries);
  for (const kind of ['checked', 'carry'])
    for (const name of cabin.options) {
      const rules = entry[kind].filter((r) => r.cabin === name);
      const listed = new Set();
      for (const r of rules)
        for (const family of new Set(r.families)) {
          const id = JSON.stringify([family, r.from, r.to, r.scope, r.except, !!r.oneWay]);
          if (listed.has(id)) issues.push(`${kind}/${name}/${family}: 同一航線範圍重複列出`);
          listed.add(id);
        }
      if (rules.length < 2) continue;
      const seen = new Set();
      const named = new Set(rules.flatMap((r) => [...r.from, ...r.to]).filter((p) => /^[A-Z0-9]{3}$/.test(p)));
      const home = (code) => codes.find((c) => countries[c].includes(code));
      const points = [
        ...codes.map((country) => ({ country, iata: '' })),
        ...[...named].map((iata) => ({ iata, country: home(iata) })),
      ];
      for (const from of points)
        for (const to of points) {
          const values = new Map();
          for (const rule of mostSpecific(rules, from, to))
            for (const family of rule.families) {
              const key = family.normalize('NFKC').trim().toLowerCase();
              const value = JSON.stringify(allowance[kind].map((k) => rule[k] ?? null));
              if (values.has(key) && values.get(key) !== value) {
                const id = key + value + values.get(key);
                if (seen.has(id)) continue;
                seen.add(id);
                issues.push(
                  `${kind}/${name}/${family}: ${from.iata || from.country}→${to.iata || to.country} 有兩種額度 ${values.get(key)} 與 ${value}`,
                );
              } else values.set(key, value);
            }
        }
    }
  for (const { cabin: name, families } of entry.familySets ?? []) {
    const known = new Set(entry.checked.filter((r) => r.cabin === name).flatMap((r) => r.families));
    for (const f of families)
      if (!known.has(f)) issues.push(`familySets/${name}: 票種「${f}」沒有對應的託運規則`);
  }
  return issues;
}
