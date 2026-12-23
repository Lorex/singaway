import { isDeepStrictEqual } from 'node:util';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import type { BaggageGuide, CabinClass, CarryAllowance, FlightOffer } from './providers/types.js';

const cabinNames = new Map<string, CabinClass>([
  ['economy', 'economy'],
  ['經濟艙', 'economy'],
  ['premium_economy', 'premium_economy'],
  ['豪華經濟艙', 'premium_economy'],
  ['business', 'business'],
  ['商務艙', 'business'],
  ['first', 'first'],
  ['頭等艙', 'first'],
]);

interface ReferenceRow {
  origin: string;
  destination: string;
  direct_only: number;
  family_sets: string;
  notes: string;
  policy: string;
  travel_lote: string | null;
  bag_facts: string | null;
}

interface Scored {
  score: number;
}
interface CheckedRow extends Scored {
  family: string;
  pieces: number | null;
  kgEach: number | null;
  totalKg: number | null;
  rbd: number;
  maxCm: string | null;
  maxLinearCm: number | null;
}
interface CarryRow extends Scored {
  family: string;
  pieces: number | null;
  kgEach: number | null;
  totalKg: number | null;
  maxCm: string | null;
  maxLinearCm: number | null;
  personalPieces: number | null;
  personalKg: number | null;
  personalCm: string | null;
  notes: string | null;
}
interface SpecialRow extends Scored {
  category: string;
  cabins: string | null;
  families: string | null;
  title: string;
  text: string;
  fee: string | null;
  effectiveFrom: string | null;
  source: string;
}
interface Route {
  originAirport: string;
  destinationAirport: string;
  origin: string;
  destination: string;
}

// Resolve the published wording of a route. A broader rule never adds to a specific one.
const scoredRules = (table: string, columns: string, filter: string) => {
  const rank = (side: string, end: string) => `(
    SELECT max(rank) FROM baggage_places
    WHERE scope_id = s.id AND side = '${side}' AND place IN (@${end}Airport, @${end}, '*'))`;
  return `
    SELECT ${columns}, max(
      ifnull(${rank('from', 'origin')} + ${rank('to', 'destination')}, -1),
      CASE WHEN s.one_way THEN -1
        ELSE ifnull(${rank('from', 'destination')} + ${rank('to', 'origin')}, -1) END
    ) AS score
    FROM ${table} r JOIN baggage_scopes s ON s.id = r.scope_id
    WHERE r.airline = @airline ${filter}
      AND s.scope IN ('all', CASE WHEN @origin = @destination THEN 'domestic' ELSE 'international' END)
      AND NOT EXISTS (
        SELECT 1 FROM baggage_places WHERE scope_id = s.id AND side = 'except'
          AND place IN (@originAirport, @origin, @destinationAirport, @destination, '*'))
  `;
};

function mostSpecific<T extends Scored>(rows: T[]) {
  const top = Math.max(0, ...rows.map((r) => r.score));
  return rows.filter((r) => r.score === top);
}

function agreed<T>(values: (T | null | undefined)[]): T | undefined {
  const [first] = values;
  return first != null && values.every((v) => isDeepStrictEqual(v, first)) ? first : undefined;
}

const parse = (value: string | null) => (value ? JSON.parse(value) : undefined);

// Do not turn a generic economy chart into a fare or a domestic baggage policy.
function economyGuide(row: ReferenceRow, carrier: string): Partial<BaggageGuide> {
  const cabin = row.travel_lote && JSON.parse(row.travel_lote);
  const checked = row.bag_facts && JSON.parse(row.bag_facts);
  const domestic = row.origin === row.destination;
  const piece = checked?.kind === 'piece' && checked.weights.length === 1;
  const useStandard =
    piece &&
    (!domestic || ['US', 'CA'].includes(row.origin)) &&
    !['GA', 'TK', 'QF', 'HA'].includes(carrier);
  const fees =
    domestic && checked?.domesticFees?.[0] === row.origin ? checked.domesticFees : undefined;
  const carryKg = checked ? checked.carryKg : cabin?.cabinKg;
  return {
    carryCm: checked ? checked.carryCm : cabin?.cabinCm,
    carryLinearCm: checked?.carryLinearCm,
    carryIncluded: checked?.carryIncluded,
    carryKgEach: !checked?.carryCombined ? (carryKg ?? undefined) : undefined,
    carryTotalKg: checked?.carryCombined ? carryKg : undefined,
    personalItem: checked?.personalNone ? 'none' : (checked?.personalCm ?? cabin?.personalItem),
    personalKg: checked?.personalKg,
    firstBag: fees ? fees[1] + ' ' + fees[2] : undefined,
    secondBag: fees?.[3] ? fees[1] + ' ' + fees[3] : undefined,
    feeConditions: fees?.[4],
    checkedCm: checked?.sizeCm,
    linearCm: checked?.linearCm,
    standardKg: useStandard ? checked.weights[0] : undefined,
  };
}

export function openBaggagePolicy(
  filename = fileURLToPath(new URL('../data/singaway.sqlite', import.meta.url)),
) {
  const db = new Database(filename, { readonly: true });
  const reference = db.prepare<[string, string, string], ReferenceRow>(`
    SELECT o.country AS origin, d.country AS destination, ifnull(p.iata, a.iata) AS policy,
      ifnull(p.direct_only, a.direct_only) AS direct_only,
      ifnull(p.family_sets, a.family_sets) AS family_sets, ifnull(p.notes, a.notes) AS notes,
      r.travel_lote, r.bag_facts
    FROM baggage_airlines a
    LEFT JOIN baggage_airlines p ON p.iata = a.follows
    LEFT JOIN baggage_reference r ON r.iata = ifnull(p.iata, a.iata)
    JOIN baggage_airports o ON o.iata = ?
    JOIN baggage_airports d ON d.iata = ?
    WHERE a.iata = ?
  `);
  type Query = Route & { airline: string; cabin: CabinClass };
  const checkedRules = db.prepare<[Query], CheckedRow>(
    scoredRules(
      'baggage_rules',
      'family, pieces, kg_each AS kgEach, total_kg AS totalKg, rbd, max_cm AS maxCm, max_linear_cm AS maxLinearCm',
      'AND r.cabin = @cabin',
    ) + 'ORDER BY family',
  );
  const carryRules = db.prepare<[Query], CarryRow>(
    scoredRules(
      'baggage_carry',
      `family, pieces, kg_each AS kgEach, total_kg AS totalKg, max_cm AS maxCm,
       max_linear_cm AS maxLinearCm, personal_pieces AS personalPieces, personal_kg AS personalKg,
       personal_cm AS personalCm, r.notes`,
      'AND r.cabin = @cabin',
    ) + 'ORDER BY family',
  );
  const specialRules = db.prepare<[Route & { airline: string }], SpecialRow>(
    scoredRules(
      'baggage_special',
      'category, cabins, families, title, text, fee, effective_from AS effectiveFrom, source',
      '',
    ) + 'ORDER BY r.id',
  );

  function carryLimits(row: CarryRow): CarryAllowance {
    return {
      family: row.family,
      ...(row.pieces != null && { carryPieces: row.pieces }),
      ...(row.kgEach != null && { carryKgEach: row.kgEach }),
      ...(row.totalKg != null && { carryTotalKg: row.totalKg }),
      ...(row.maxCm && { carryCm: parse(row.maxCm) }),
      ...(row.maxLinearCm != null && { carryLinearCm: row.maxLinearCm }),
      ...(row.personalPieces != null && { personalPieces: row.personalPieces }),
      ...(row.personalKg != null && { personalKg: row.personalKg }),
      ...(row.personalCm
        ? { personalItem: parse(row.personalCm) }
        : row.personalPieces === 0 && { personalItem: 'none' as const }),
      ...(row.notes && { notes: row.notes }),
    };
  }

  function single(
    offer: Pick<FlightOffer, 'provider' | 'segments' | 'extensions'>,
    requested?: CabinClass,
  ): BaggageGuide | undefined {
    if (offer.provider !== 'serpapi' || offer.segments.length !== 1) return;
    const [s] = offer.segments;
    const carrier = s.flightNumber
      .replace(/\s/g, '')
      .toUpperCase()
      .match(/^([A-Z0-9]{2})\d{1,4}[A-Z]?$/)?.[1];
    const actual = cabinNames.get(
      s.travelClass
        ?.trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_')
        .replace(/_class$/, '') ?? '',
    );
    const cabin = actual ?? (!s.travelClass?.trim() ? requested : undefined);
    if (!carrier || !cabin) return;
    if (
      (s.operatedBy && s.operatedBy !== s.airline) ||
      [s.airline, ...s.extensions, ...offer.extensions].some((v) =>
        /operated by|code[ -]?share|共掛|共用班號|實際承運|執飛/i.test(v),
      )
    )
      return;
    const row = reference.get(s.originCode, s.destinationCode, carrier);
    if (!row) return;
    const query: Query = {
      airline: row.policy,
      cabin,
      originAirport: s.originCode,
      destinationAirport: s.destinationCode,
      origin: row.origin,
      destination: row.destination,
    };
    const checked = mostSpecific(checkedRules.all(query).filter((r) => r.score >= 0));
    const carry = mostSpecific(carryRules.all(query).filter((r) => r.score >= 0));
    if (
      !checked.length &&
      !carry.length &&
      (cabin !== 'economy' || (!row.travel_lote && !row.bag_facts))
    )
      return;
    const families = new Set(checked.map((r) => r.family));
    const verified = (JSON.parse(row.family_sets) as { cabin: string; families: string[] }[]).find(
      (set) => set.cabin === cabin && set.families.every((f) => families.has(f)),
    )?.families;
    const guide: BaggageGuide = {
      carrier,
      cabin,
      directOnly: !!row.direct_only,
      rules: checked.map(({ family, pieces, kgEach, totalKg, rbd }) => ({
        family,
        pieces,
        kgEach,
        totalKg,
        ...(rbd && { rbd: true }),
      })),
      ...(verified && { verifiedFamilies: verified }),
      ...(cabin === 'economy' ? economyGuide(row, row.policy) : {}),
    };
    const included = checked.filter((r) => r.pieces !== 0);
    if (included.length) {
      // Published route rules win over a generic chart, including its missing limits.
      guide.standardKg = agreed(included.map((r) => r.kgEach));
      guide.checkedCm = agreed(included.map((r) => r.maxCm).map(parse)) ?? guide.checkedCm;
      guide.linearCm = agreed(included.map((r) => r.maxLinearCm)) ?? guide.linearCm;
    }
    if (carry.length) {
      const limits = carry.map((r) => carryLimits(r));
      for (const key of [
        'carryKgEach',
        'carryTotalKg',
        'carryCm',
        'carryLinearCm',
        'carryIncluded',
        'personalKg',
      ] as const)
        delete guide[key];
      // Without a fare name, state only what every fare of the cabin has in common.
      const { family, ...first } = limits[0];
      const shared = Object.fromEntries(
        Object.entries(first).filter(([key, value]) =>
          limits.every((l) => isDeepStrictEqual(l[key as keyof CarryAllowance], value)),
        ),
      );
      Object.assign(guide, shared);
      if (limits.length > 1 && limits.some((l) => !isDeepStrictEqual({ ...l, family }, limits[0])))
        guide.carryRules = limits;
    }
    return guide;
  }

  function lookup(
    offer: Pick<FlightOffer, 'provider' | 'segments' | 'extensions'>,
    requested?: CabinClass,
  ) {
    const { segments } = offer;
    if (
      !segments.length ||
      segments.some((s, i) => i && segments[i - 1].destinationCode !== s.originCode)
    )
      return;
    const guides = segments.map((s) => single({ ...offer, segments: [s] }, requested));
    const first = guides[0];
    if (!first) return;
    // Only use a single guide for a connection when every flight has identical restrictions.
    if (guides.length > 1 && guides.slice(1).some((g) => !isDeepStrictEqual(g, first))) return;
    return {
      ...first,
      flightNumbers: segments.map((s) => s.flightNumber.replace(/\s/g, '').toUpperCase()),
    };
  }

  /** Rules that depend on the traveller or the item, loaded when the details are opened. */
  function special(carrier: string, originAirport: string, destinationAirport: string, cabin: CabinClass) {
    const row = reference.get(originAirport, destinationAirport, carrier);
    if (!row) return;
    const rules = specialRules
      .all({
        airline: row.policy,
        originAirport,
        destinationAirport,
        origin: row.origin,
        destination: row.destination,
      })
      .filter((r) => r.score >= 0 && (!r.cabins || JSON.parse(r.cabins).includes(cabin)))
      .map(({ category, title, text, fee, families, effectiveFrom, source }) => ({
        category,
        title,
        text,
        ...(fee && { fee }),
        ...(families && { families: JSON.parse(families) as string[] }),
        ...(effectiveFrom && { effectiveFrom }),
        source,
      }));
    return { carrier, policy: row.policy, notes: row.notes, rules };
  }
  return { lookup, special, close: () => db.close() };
}
