// Keep installation independent of the TypeScript build and of live provider credentials.
import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { carrier, countries, regions } from './baggage-schema.mjs';

const data = fileURLToPath(new URL('../data/', import.meta.url));
const country = z
  .string()
  .regex(/^[A-Z]{2}$/)
  .refine((code) => Object.hasOwn(countries, code));
const entries = readdirSync(join(data, 'airlines'))
  .filter((file) => file.endsWith('.json'))
  .sort()
  .map((file) => {
    const result = carrier.safeParse(JSON.parse(readFileSync(join(data, 'airlines', file), 'utf8')));
    if (!result.success) throw new Error(file + '：' + result.error.message);
    if (file !== result.data.iata + '.json') throw new Error(file + ' 與航空公司代碼不符');
    return result.data;
  });
if (!entries.length) throw new Error('缺少航空公司行李資料');
const byCode = new Map(entries.map((a) => [a.iata, a]));
for (const { iata, follows } of entries)
  if (follows && (!byCode.has(follows) || byCode.get(follows).follows))
    throw new Error(iata + ' 沿用的 ' + follows + ' 沒有自己的規則');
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
// Low-cost or not, for every airline. No flight API tells them apart.
const types = z
  .object({
    checkedOn: z.string().date(),
    airlines: z.record(
      z.string().regex(/^(?=.*[A-Z])[A-Z0-9]{2}$/),
      z.object({ nameEn: z.string().min(1), lowCost: z.boolean(), note: z.string().min(1).optional(), source: z.string().url() }).strict(),
    ),
  })
  .strict()
  .parse(JSON.parse(readFileSync(join(data, 'airline-types.json'), 'utf8')));
const untyped = entries.filter(({ iata }) => !types.airlines[iata]).map(({ iata }) => iata);
if (untyped.length) throw new Error('airline-types.json 缺少 ' + untyped.join('、'));

// Raise this when the tables change, so that an older file is rebuilt.
const layout = 3;
const version = createHash('sha256')
  .update(JSON.stringify([layout, entries, countries, regions, reference, types]))
  .digest('hex');
const tables = `
  DROP TABLE IF EXISTS baggage_rules;
  DROP TABLE IF EXISTS baggage_cabins;
  DROP TABLE IF EXISTS baggage_carry;
  DROP TABLE IF EXISTS baggage_special;
  DROP TABLE IF EXISTS baggage_places;
  DROP TABLE IF EXISTS baggage_scopes;
  DROP TABLE IF EXISTS baggage_reference;
  DROP TABLE IF EXISTS baggage_airports;
  DROP TABLE IF EXISTS baggage_airlines;
  DROP TABLE IF EXISTS airline_types;
  CREATE TABLE airline_types (
    iata TEXT PRIMARY KEY, name_en TEXT NOT NULL, low_cost INTEGER NOT NULL CHECK (low_cost IN (0, 1)),
    note TEXT, source TEXT NOT NULL, checked_on TEXT NOT NULL
  ) WITHOUT ROWID;
  CREATE TABLE baggage_airlines (
    iata TEXT PRIMARY KEY, name TEXT NOT NULL, name_en TEXT NOT NULL, country TEXT NOT NULL,
    website TEXT, status TEXT NOT NULL, follows TEXT REFERENCES baggage_airlines(iata),
    checked_on TEXT NOT NULL, sources TEXT NOT NULL, notes TEXT NOT NULL,
    direct_only INTEGER NOT NULL, family_sets TEXT NOT NULL, gaps TEXT NOT NULL
  ) WITHOUT ROWID;
  CREATE TABLE baggage_airports (iata TEXT PRIMARY KEY, country TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE baggage_reference (
    iata TEXT PRIMARY KEY, travel_lote TEXT, bag_facts TEXT
  ) WITHOUT ROWID;
  -- A scope is the published route wording. Regions are resolved to countries below it.
  CREATE TABLE baggage_scopes (
    id INTEGER PRIMARY KEY, definition TEXT NOT NULL UNIQUE,
    scope TEXT NOT NULL CHECK (scope IN ('international', 'domestic', 'all')),
    one_way INTEGER NOT NULL
  );
  -- rank: 3 airport, 2 country, 1 region, 0 anywhere. The highest total wins on a route.
  CREATE TABLE baggage_places (
    scope_id INTEGER NOT NULL REFERENCES baggage_scopes(id),
    side TEXT NOT NULL CHECK (side IN ('from', 'to', 'except')),
    place TEXT NOT NULL, rank INTEGER NOT NULL,
    PRIMARY KEY (scope_id, side, place)
  ) WITHOUT ROWID;
  CREATE TABLE baggage_rules (
    airline TEXT NOT NULL REFERENCES baggage_airlines(iata), cabin TEXT NOT NULL,
    scope_id INTEGER NOT NULL REFERENCES baggage_scopes(id), family TEXT NOT NULL,
    pieces INTEGER, kg_each REAL, total_kg REAL, rbd INTEGER NOT NULL,
    max_cm TEXT, max_linear_cm REAL, notes TEXT, source TEXT NOT NULL,
    PRIMARY KEY (airline, cabin, scope_id, family)
  ) WITHOUT ROWID;
  CREATE TABLE baggage_carry (
    airline TEXT NOT NULL REFERENCES baggage_airlines(iata), cabin TEXT NOT NULL,
    scope_id INTEGER NOT NULL REFERENCES baggage_scopes(id), family TEXT NOT NULL,
    pieces INTEGER, kg_each REAL, total_kg REAL, total_includes_personal INTEGER NOT NULL,
    max_cm TEXT, max_linear_cm REAL,
    personal_pieces INTEGER, personal_kg REAL, personal_cm TEXT, notes TEXT, source TEXT NOT NULL,
    PRIMARY KEY (airline, cabin, scope_id, family)
  ) WITHOUT ROWID;
  CREATE TABLE baggage_special (
    id INTEGER PRIMARY KEY, airline TEXT NOT NULL REFERENCES baggage_airlines(iata),
    category TEXT NOT NULL, cabins TEXT, families TEXT,
    scope_id INTEGER NOT NULL REFERENCES baggage_scopes(id),
    title TEXT NOT NULL, text TEXT NOT NULL, pieces INTEGER, kg REAL, max_linear_cm REAL,
    fee TEXT, effective_from TEXT, source TEXT NOT NULL
  );
  CREATE INDEX baggage_special_airline ON baggage_special (airline);
`;

function insertInto(db, table, columns) {
  const names = columns.split(' ');
  return db.prepare(
    `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map((n) => '@' + n).join(', ')})`,
  );
}
const json = (value) => (value == null ? null : JSON.stringify(value));

export function seedBaggage(filename = join(data, 'singaway.sqlite')) {
  mkdirSync(dirname(filename), { recursive: true });
  const db = new Database(filename);
  try {
    // Never touch starred_flights. A failed import rolls back the entire snapshot.
    db.transaction(() => {
      db.exec('CREATE TABLE IF NOT EXISTS baggage_seed (version TEXT PRIMARY KEY)');
      if (db.prepare('SELECT 1 FROM baggage_seed WHERE version = ?').get(version)) return;
      db.exec(tables + 'DELETE FROM baggage_seed;');

      const insertType = db.prepare('INSERT INTO airline_types VALUES (?, ?, ?, ?, ?, ?)');
      for (const [code, { nameEn, lowCost, note, source }] of Object.entries(types.airlines))
        insertType.run(code, nameEn, Number(lowCost), note ?? null, source, types.checkedOn);
      const insertReference = db.prepare('INSERT INTO baggage_reference VALUES (?, ?, ?)');
      for (const [code, row] of Object.entries(reference))
        insertReference.run(code, json(row.travelLote), json(row.bagFacts));
      const insertAirport = db.prepare('INSERT INTO baggage_airports VALUES (?, ?)');
      for (const [code, airports] of Object.entries(countries))
        for (const airport of airports.trim().split(/\s+/)) insertAirport.run(airport, code);

      const insertScope = db.prepare(
        'INSERT INTO baggage_scopes (definition, scope, one_way) VALUES (?, ?, ?)',
      );
      const insertPlace = db.prepare(`
        INSERT INTO baggage_places VALUES (?, ?, ?, ?)
        ON CONFLICT DO UPDATE SET rank = max(rank, excluded.rank)`);
      const scopes = new Map();
      function scopeId({ from, to, scope, except = [], oneWay = false }) {
        const definition = JSON.stringify({ from, to, scope, except, oneWay });
        if (!scopes.has(definition)) {
          const id = insertScope.run(definition, scope, Number(oneWay)).lastInsertRowid;
          for (const [side, places] of Object.entries({ from, to, except }))
            for (const place of places) {
              if (regions[place]) for (const c of regions[place]) insertPlace.run(id, side, c, 1);
              else insertPlace.run(id, side, place, place === '*' ? 0 : place.length);
            }
          scopes.set(definition, id);
        }
        return scopes.get(definition);
      }

      const insertAirline = insertInto(
        db,
        'baggage_airlines',
        'iata name name_en country website status follows checked_on sources notes direct_only family_sets gaps',
      );
      const insertRule = insertInto(
        db,
        'baggage_rules',
        'airline cabin scope_id family pieces kg_each total_kg rbd max_cm max_linear_cm notes source',
      );
      const insertCarry = insertInto(
        db,
        'baggage_carry',
        'airline cabin scope_id family pieces kg_each total_kg total_includes_personal max_cm max_linear_cm personal_pieces personal_kg personal_cm notes source',
      );
      const insertSpecial = insertInto(
        db,
        'baggage_special',
        'airline category cabins families scope_id title text pieces kg max_linear_cm fee effective_from source',
      );
      // Airlines first: a subsidiary can precede the code that it follows.
      for (const a of [...entries].sort((x, y) => Number(!!x.follows) - Number(!!y.follows)))
        insertAirline.run({
          iata: a.iata,
          name: a.name,
          name_en: a.nameEn,
          country: a.country,
          website: a.website ?? null,
          status: a.status,
          follows: a.follows ?? null,
          checked_on: a.checkedOn,
          sources: JSON.stringify(a.sources),
          notes: a.notes,
          direct_only: Number(!!a.directSaleOnly),
          family_sets: JSON.stringify(a.familySets ?? []),
          gaps: JSON.stringify(a.gaps ?? []),
        });
      for (const a of entries) {
        const shared = (r) => ({
          airline: a.iata,
          cabin: r.cabin,
          scope_id: scopeId(r),
          pieces: r.pieces ?? null,
          kg_each: r.kgEach ?? null,
          total_kg: r.totalKg ?? null,
          max_cm: json(r.maxCm),
          max_linear_cm: r.maxLinearCm ?? null,
          notes: r.notes ?? null,
          source: r.source,
        });
        for (const r of a.checked)
          for (const family of new Set(r.families))
            insertRule.run({ ...shared(r), family, rbd: Number(!!r.rbd) });
        for (const r of a.carry)
          for (const family of new Set(r.families))
            insertCarry.run({
              ...shared(r),
              family,
              total_includes_personal: Number(!!r.totalIncludesPersonal),
              personal_pieces: r.personalPieces ?? null,
              personal_kg: r.personalKg ?? null,
              personal_cm: json(r.personalCm),
            });
        for (const s of a.special)
          insertSpecial.run({
            airline: a.iata,
            category: s.category,
            cabins: json(s.cabins),
            families: json(s.families),
            scope_id: scopeId(s),
            title: s.title,
            text: s.text,
            pieces: s.pieces ?? null,
            kg: s.kg ?? null,
            max_linear_cm: s.maxLinearCm ?? null,
            fee: s.fee ?? null,
            effective_from: s.effectiveFrom ?? null,
            source: s.source,
          });
      }
      db.prepare('INSERT INTO baggage_seed VALUES (?)').run(version);
    }).immediate();
  } finally {
    db.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  seedBaggage(process.argv[2]);
  const total = (key) => entries.reduce((n, a) => n + a[key].length, 0);
  console.log(
    `廉航資料已就緒，${Object.values(types.airlines).filter((a) => a.lowCost).length} 家廉航。` +
      `行李資料已就緒，收錄 ${entries.length} 家航空公司，` +
      `${total('checked')} 條託運、${total('carry')} 條手提、${total('special')} 條特殊規則。`,
  );
}
