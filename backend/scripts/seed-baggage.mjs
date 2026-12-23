// Keep installation independent of the TypeScript build and of live provider credentials.
import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const data = fileURLToPath(new URL('../data/', import.meta.url));
const countries = JSON.parse(readFileSync(join(data, 'airport-countries.json'), 'utf8'));
const country = z
  .string()
  .regex(/^[A-Z]{2}$/)
  .refine((code) => Object.hasOwn(countries, code));
const rule = z
  .object({
    cabin: z.enum(['economy', 'premium_economy', 'business', 'first']),
    families: z.array(z.string().trim().min(1)).nonempty(),
    from: z.array(country).nonempty(),
    to: z.array(country).nonempty(),
    oneWay: z.boolean().optional(),
    pieces: z.number().int().nonnegative().optional(),
    kgEach: z.number().positive().optional(),
    totalKg: z.number().positive().optional(),
  })
  .strict()
  .refine(
    (r) =>
      r.totalKg != null
        ? r.pieces !== 0 && r.kgEach == null
        : r.pieces != null && (r.pieces > 0 || r.kgEach == null),
    '請分開計件與計重規則',
  );
const carrier = z
  .object({
    iata: z.string().regex(/^[A-Z0-9]{2}$/),
    name: z.string().min(1),
    sources: z.array(z.string().url().startsWith('https://')).nonempty(),
    checkedOn: z.string().date(),
    notes: z.string().min(1),
    directSaleOnly: z.boolean().optional(),
    rules: z.array(rule),
  })
  .strict();

const directory = join(data, 'baggage');
const entries = readdirSync(directory)
  .filter((file) => file.endsWith('.json'))
  .sort()
  .flatMap((file) =>
    z.array(carrier).parse(JSON.parse(readFileSync(join(directory, file), 'utf8'))),
  );
if (!entries.length) throw new Error('缺少航空公司行李資料');
const cm = z.array(z.number().positive()).length(3);
const reference = z
  .record(
    z.string().regex(/^[A-Z0-9]{2}$/),
    z
      .object({
        travelLote: z
          .object({
            cabinCm: cm,
            cabinKg: z.number().positive().nullable(),
            personalItem: z.union([cm, z.enum(['allowed', 'none', 'shared'])]),
            checkedKg: z.number().positive(),
            firstBag: z.string().min(1),
          })
          .strict()
          .optional(),
        bagFacts: z
          .object({
            kind: z.enum(['piece', 'total', 'options', 'varies']),
            weights: z.array(z.number().nonnegative()).nonempty(),
            pounds: z.number().positive().optional(),
            sizeCm: cm.optional(),
            linearCm: z.number().positive().optional(),
            carryCm: cm.optional(),
            carryLinearCm: z.number().positive().optional(),
            carryKg: z.number().positive().optional(),
            carryCombined: z.boolean().optional(),
            carryIncluded: z.enum(['yes', 'extra', 'varies']),
            personalCm: cm.optional(),
            personalKg: z.number().positive().optional(),
            personalNone: z.boolean().optional(),
            domesticFees: z
              .tuple([country, z.string(), z.string(), z.string().nullable(), z.string()])
              .optional(),
          })
          .strict()
          .optional(),
      })
      .strict(),
  )
  .parse(JSON.parse(readFileSync(join(data, 'baggage-reference.json'), 'utf8')));
const cabinData = carrier
  .pick({ iata: true, checkedOn: true, sources: true, notes: true })
  .extend({
    cabin: z.enum(['economy', 'premium_economy', 'business', 'first']),
    carryPieces: z.number().int().positive().optional(),
    verifiedFamilies: z.array(z.string().min(1)).nonempty().optional(),
    airportPair: z.tuple([z.string().length(3), z.string().length(3)]).optional(),
    domesticCountry: country.optional(),
    domestic: z
      .object({
        country,
        carryPieces: z.number().int().positive(),
        personalPieces: z.number().int().positive(),
        carryTotalKg: z.number().positive(),
        notes: z.string().min(1),
      })
      .strict()
      .optional(),
    overrides: z
      .array(
        z
          .object({
            from: country.optional(),
            between: z.tuple([country, country]).optional(),
            carryPieces: z.number().int().positive().optional(),
            carryTotalKg: z.number().positive().optional(),
            carryKgEach: z.number().positive().optional(),
            carryLinearCm: z.number().positive().optional(),
            skip: z.boolean().optional(),
          })
          .strict()
          .refine((r) => !!r.from !== !!r.between),
      )
      .optional(),
    carryKgEach: z.number().positive().optional(),
    carryTotalKg: z.number().positive().optional(),
    carryCm: cm.optional(),
    carryLinearCm: z.number().positive().optional(),
    personalCm: cm.optional(),
    personalPieces: z.number().int().nonnegative().optional(),
    checkedCm: cm.optional(),
    checkedLinearCm: z.number().positive().optional(),
    checkedKgEach: z.number().positive().optional(),
  })
  .strict()
  .refine((c) => !c.carryTotalKg || !c.carryKgEach);
const cabins = readdirSync(join(data, 'cabin'))
  .filter((file) => file.endsWith('.json'))
  .sort()
  .flatMap((file) =>
    z.array(cabinData).parse(JSON.parse(readFileSync(join(data, 'cabin', file), 'utf8'))),
  );
const version = createHash('sha256')
  .update(JSON.stringify([entries, countries, reference, cabins]))
  .digest('hex');
export function seedBaggage(filename = join(data, 'singaway.sqlite')) {
  mkdirSync(dirname(filename), { recursive: true });
  const db = new Database(filename);
  try {
    db.transaction(() => {
      db.exec(`
      CREATE TABLE IF NOT EXISTS baggage_seed (version TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS baggage_reference (
        iata TEXT PRIMARY KEY, travel_lote TEXT, bag_facts TEXT
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS baggage_cabins (
        airline TEXT NOT NULL REFERENCES baggage_airlines(iata), cabin TEXT NOT NULL,
        checked_on TEXT NOT NULL, sources TEXT NOT NULL, details TEXT NOT NULL,
        PRIMARY KEY (airline, cabin)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS baggage_airports (iata TEXT PRIMARY KEY, country TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS baggage_airlines (
        iata TEXT PRIMARY KEY, name TEXT NOT NULL, checked_on TEXT NOT NULL,
        sources TEXT NOT NULL, notes TEXT NOT NULL, direct_only INTEGER NOT NULL
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS baggage_rules (
        airline TEXT NOT NULL REFERENCES baggage_airlines(iata), cabin TEXT NOT NULL,
        origin TEXT NOT NULL, destination TEXT NOT NULL, family TEXT NOT NULL,
        pieces INTEGER, kg_each REAL, total_kg REAL,
        PRIMARY KEY (airline, cabin, origin, destination, family)
      ) WITHOUT ROWID;
    `);
      if (db.prepare('SELECT 1 FROM baggage_seed WHERE version = ?').get(version)) return;
      // Never touch starred_flights. A failed import rolls back the entire snapshot.
      db.exec(`
      DELETE FROM baggage_rules;
      DELETE FROM baggage_cabins;
      DELETE FROM baggage_airlines;
      DELETE FROM baggage_reference;
      DELETE FROM baggage_airports;
      DELETE FROM baggage_seed;
    `);
      const insertReference = db.prepare('INSERT INTO baggage_reference VALUES (?, ?, ?)');
      for (const [code, row] of Object.entries(reference)) {
        insertReference.run(
          code,
          JSON.stringify(row.travelLote) ?? null,
          JSON.stringify(row.bagFacts) ?? null,
        );
      }
      const insertAirport = db.prepare('INSERT INTO baggage_airports VALUES (?, ?)');
      for (const [code, airports] of Object.entries(countries)) {
        for (const airport of airports.split(' ')) insertAirport.run(airport, code);
      }
      const insertCarrier = db.prepare('INSERT INTO baggage_airlines VALUES (?, ?, ?, ?, ?, ?)');
      const insertRule = db.prepare('INSERT INTO baggage_rules VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      for (const a of entries) {
        insertCarrier.run(
          a.iata,
          a.name,
          a.checkedOn,
          JSON.stringify(a.sources),
          a.notes,
          Number(!!a.directSaleOnly),
        );
        for (const r of a.rules) {
          const routes = new Set();
          for (const from of r.from)
            for (const to of r.to) {
              routes.add(from + to);
              if (!r.oneWay) routes.add(to + from);
            }
          for (const pair of routes)
            for (const family of r.families) {
              try {
                insertRule.run(
                  a.iata,
                  r.cabin,
                  pair.slice(0, 2),
                  pair.slice(2),
                  family,
                  r.pieces ?? null,
                  r.kgEach ?? null,
                  r.totalKg ?? null,
                );
              } catch (err) {
                throw new Error([a.iata, r.cabin, pair, family].join(' '), { cause: err });
              }
            }
        }
      }
      const insertCabin = db.prepare('INSERT INTO baggage_cabins VALUES (?, ?, ?, ?, ?)');
      for (const { iata, cabin, checkedOn, sources, ...details } of cabins) {
        insertCabin.run(iata, cabin, checkedOn, JSON.stringify(sources), JSON.stringify(details));
      }
      db.prepare('INSERT INTO baggage_seed VALUES (?)').run(version);
    }).immediate();
  } finally {
    db.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  seedBaggage(process.argv[2]);
  const active = entries.filter((a) => a.rules.length);
  console.log(
    '行李資料已就緒，收錄 ' +
      entries.length +
      ' 家航空公司，' +
      active.length +
      ' 家可查，共 ' +
      active.reduce((n, a) => n + a.rules.length, 0) +
      ' 條規則，' +
      cabins.length +
      ' 筆艙等限制。',
  );
}
