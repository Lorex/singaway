import { isDeepStrictEqual } from 'node:util';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import type { BaggageGuide, CabinClass, FlightOffer } from './providers/types.js';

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
  travel_lote: string | null;
  bag_facts: string | null;
  details: string | null;
}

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
  const reference = db.prepare<[CabinClass, string, string, string], ReferenceRow>(`
    SELECT o.country AS origin, d.country AS destination, a.direct_only, r.travel_lote, r.bag_facts, c.details
    FROM baggage_airlines a
    LEFT JOIN baggage_reference r ON a.iata = r.iata
    LEFT JOIN baggage_cabins c ON a.iata = c.airline AND c.cabin = ?
    JOIN baggage_airports o ON o.iata = ?
    JOIN baggage_airports d ON d.iata = ?
    WHERE a.iata = ?
  `);
  const rules = db.prepare<[string, CabinClass, string, string], BaggageGuide['rules'][number]>(`
    SELECT family, pieces, kg_each AS kgEach, total_kg AS totalKg FROM baggage_rules
    WHERE airline = ? AND cabin = ? AND origin = ? AND destination = ?
  `);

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
    const row = reference.get(cabin, s.originCode, s.destinationCode, carrier);
    if (!row) return;
    const matches = rules.all(carrier, cabin, row.origin, row.destination);
    const international = row.origin !== row.destination;
    const raw = row.details && JSON.parse(row.details);
    if (
      raw?.airportPair &&
      ![s.originCode, s.destinationCode].every((code) => raw.airportPair.includes(code))
    )
      return;
    // Domestic travel may follow different rules even in the same cabin.
    if (!international && raw?.domestic?.country === row.origin) {
      const { country, ...local } = raw.domestic;
      return { carrier, cabin, directOnly: !!row.direct_only, rules: matches, ...local };
    }
    const inScope = raw?.domesticCountry
      ? !international && row.origin === raw.domesticCountry
      : international;
    const details = inScope ? raw : undefined;
    if (
      !matches.length &&
      !details &&
      (cabin !== 'economy' || (!row.travel_lote && !row.bag_facts))
    )
      return;
    const guide: BaggageGuide = {
      carrier,
      cabin,
      directOnly: !!row.direct_only,
      rules: matches,
      ...(cabin === 'economy' ? economyGuide(row, carrier) : {}),
    };
    if (details) {
      const {
        airportPair,
        domestic,
        checkedKgEach,
        checkedLinearCm,
        personalCm,
        domesticCountry,
        overrides,
        ...carry
      } = details;
      for (const { from, between, skip, ...change } of overrides ?? []) {
        const matchesRoute = between
          ? between.includes(row.origin) && between.includes(row.destination)
          : from === row.origin;
        if (!matchesRoute) continue;
        if (skip) return;
        Object.assign(carry, change);
      }
      // A limit omitted from a route-dependent cabin policy cannot be filled by a generic chart.
      delete guide.carryKgEach;
      delete guide.carryTotalKg;
      Object.assign(guide, carry);
      guide.personalItem = personalCm ?? guide.personalItem;
      guide.linearCm = checkedLinearCm ?? guide.linearCm;
      guide.standardKg = checkedKgEach ?? guide.standardKg;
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
  return { lookup, close: () => db.close() };
}
