import type { FlightOffer, FlightSearchRequest } from '../types/flight';
import { flownRoute } from './flightPlan';
import { matchesCarriers, type CarrierLimit } from './carriers';
import { matchesDepartureSlot, withinPrice, type PriceLimit } from './ranges';
import { extractDate, type TimeSlot } from './format';
import { countryOf, shortAirport } from './places';

export interface LegFilter {
  stops: 'all' | 'direct' | 'one';
  airline: string;
  carriers: CarrierLimit;
  limit: PriceLimit;
  slot: TimeSlot;
}

export function matchesLeg(o: FlightOffer, f: LegFilter) {
  return (f.stops === 'all' || o.stops <= (f.stops === 'direct' ? 0 : 1)) &&
    (!f.airline || o.airlines.includes(f.airline)) &&
    matchesCarriers(o, f.carriers) &&
    withinPrice(o.price, f.limit) &&
    matchesDepartureSlot(f.slot, o.segments[0]?.departureTime ?? '');
}

interface Side {
  request: FlightSearchRequest;
  filter: LegFilter;
  offers?: FlightOffer[];
  selected: FlightOffer;
}

/**
 * Use the chosen airport pairs, not the chosen fares. Both scenarios share the
 * same cheapest outbound. The quoted price already covers the whole party.
 */
export function compareAirports(out: Side, back: Side) {
  const { adults, currency } = out.request;
  if (back.request.adults !== adults || back.request.currency !== currency ||
      [out, back].some((s) => s.request.tripType !== 'one_way')) return null;
  const there = flownRoute(out.selected);
  const home = flownRoute(back.selected);
  const same = { origin: there.destination, destination: there.origin };
  const chosenDifferent = same.origin !== home.origin || same.destination !== home.destination;
  const changeArrival = (countryOf(there.destination) === 'TW' && countryOf(there.origin) !== 'TW') ||
    (!!out.request.origin?.includes(',') && !out.request.destination?.includes(','));
  const cheapest = (side: Side, accept: (route: typeof home) => boolean) => {
    let best: { price: number; route: typeof home } | undefined;
    for (const o of side.offers ?? []) {
      if (o.currency !== currency || o.price === null || !Number.isFinite(o.price) ||
          !o.segments.length || extractDate(o.segments[0].departureTime) !== side.request.outboundDate ||
          !matchesLeg(o, side.filter)) continue;
      const route = flownRoute(o);
      if (accept(route) && (!best || o.price < best.price)) best = { price: o.price, route };
    }
    return best;
  };
  const pair = (r: typeof home) => (t: typeof home) =>
    r.origin === t.origin && r.destination === t.destination;
  const first = cheapest(out, pair(there));
  const regular = cheapest(back, pair(same));
  // A round-trip selection has no B yet. Keep the return destination fixed when both ends are abroad.
  const alternate = cheapest(back, chosenDifferent ? pair(home) : (r) => changeArrival
    ? r.origin === same.origin && r.destination !== same.destination
    : r.destination === same.destination && r.origin !== same.origin);
  const total = (o?: { price: number }) => first && o ? first.price + o.price : null;
  const round = total(regular);
  const open = total(alternate);
  return {
    there, same, chosenDifferent, other: alternate?.route ?? (chosenDifferent ? home : undefined),
    round, open,
  };
}

export const stopLimits: Record<LegFilter['stops'], string> = {
  all: '不限轉機',
  direct: '只看直飛',
  one: '最多轉機一次',
};

type Route = ReturnType<typeof flownRoute>;

/** Names of the two trips: back from the airport of arrival, or in and out of different ones. */
export function describeRoutes(there: Route, other: Route) {
  const from = shortAirport(there.origin);
  const to = shortAirport(there.destination);
  const start = shortAirport(other.origin);
  const end = shortAirport(other.destination);
  const via = to + '進、' + start + '出';
  return {
    regular: from + ' → ' + to + ' 同點來回',
    alternate: other.origin === there.destination ? from + ' → ' + to + ' → ' + end
      : other.destination === there.origin ? via : via + '，回' + end,
  };
}

/** Compare what the chosen flights cost with the cheapest fare of the other route. */
export function routeComparison(value: ReturnType<typeof compareAirports>, total: number | null) {
  if (!value?.other || total === null) return null;
  const { there, other, chosenDifferent, round, open } = value;
  const price = chosenDifferent ? round : open;
  if (price === null || price === total) return null;
  const { regular, alternate } = describeRoutes(there, other);
  return {
    selected: { name: chosenDifferent ? alternate : regular, price: total },
    alternative: { name: chosenDifferent ? regular : alternate, price },
    dearer: total > price,
    against: '比' + (chosenDifferent ? '同點來回' : alternate),
    gap: Math.abs(total - price),
  };
}
