import { matchesLeg, stopLimits, type LegFilter } from '../utils/airportComparison';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import type { FlightOffer, MultiCityLeg, SortOption } from '../types/flight';
import { periods, slotName } from '../utils/journey';
import { priceSteps } from '../utils/priceSteps';
import {
  day,
  priceBounds,
  priceLabel,
  slotRange,
  timeRange,
  toSlot,
  type PriceLimit,
} from '../utils/ranges';
import { FilterMenu } from './FilterMenu';
import { carrierLimits, matchesCarriers, type CarrierLimit } from '../utils/carriers';
import {
  formatPrice,
  getDepartureTimeSlot,
  type NamedSlot,
  type TimeSlot,
} from '../utils/format';
import type { useFlightStars } from './useFlightStars';
import { FlightCard } from './FlightCard';
import { AirportChips } from './AreaResults';
import { flownRoute } from '../utils/flightPlan';
import type { AirportEnds } from '../utils/areaSearch';

interface Props {
  offers?: FlightOffer[];
  /** Which ends are a whole area, to choose among their airports. */
  areas?: { origin: boolean; destination: boolean };
  remaining?: Set<string>;
  showAirportNames: boolean;
  /** Called with the airports chosen among them. */
  onAirport?: (end: keyof AirportEnds, code: string, opposite: string[]) => void;
  status?: ReactNode;
  stars: ReturnType<typeof useFlightStars>;
  starUnavailable?: boolean;
  searchKey: string;
  children: ReactNode;
  previous?: FlightOffer;
  previousDestination?: string;
  leg: MultiCityLeg;
  filters: LegFilter;
  sort: SortOption;
  ends: FilterSettings['ends'];
  change: (patch: Partial<FilterSettings>) => void;
  adults: number;
  setSlot: (v: TimeSlot) => void;
  selected?: FlightOffer;
  onSelect: (offer: FlightOffer) => void;
}

type StopLimit = LegFilter['stops'];
export interface FilterSettings {
  stops: StopLimit;
  airline: string;
  carriers: CarrierLimit;
  sort: SortOption;
  ends: Record<keyof AirportEnds, string[]>;
  limit: PriceLimit;
}
export const allAirports: FilterSettings['ends'] = { origin: [], destination: [] };
const sorts: Record<SortOption, string> = {
  price: '價格最低',
  duration: '飛行時間最短',
  departure: '最早出發',
  best: '推薦優先',
};
const noLimit: PriceLimit = { min: null, max: null };

/** A popular route has hundreds of flights, too many to draw at once. */
const cardsAtOnce = 40;

export function FilterBar({
  previous,
  previousDestination,
  offers = [],
  areas,
  remaining,
  showAirportNames,
  onAirport,
  status,
  stars,
  starUnavailable,
  searchKey,
  children,
  leg,
  filters,
  sort,
  ends: chosenEnds,
  change,
  adults,
  setSlot,
  selected,
  onSelect,
}: Props) {
  const { stops, airline, carriers, slot, limit } = filters;
  const setLimit = (value: PriceLimit) => change({ limit: value });
  const list = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(true);
  const [shown, setShown] = useState(cardsAtOnce);
  const loaded = offers.length > 0;
  const airlines = Array.from(new Set(offers.flatMap((o) => o.airlines)));
  if (airline && !airlines.includes(airline)) airlines.push(airline);
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
    setShown(cardsAtOnce);
  }, [searchKey, loaded, stops, airline, carriers, slot, limit.min, limit.max, sort, chosenEnds.origin, chosenEnds.destination]);

  const choosable = (areas?.origin || areas?.destination) &&
    (loaded || !!remaining?.size || !!chosenEnds.origin.length || !!chosenEnds.destination.length);
  const prices = offers.flatMap((o) => (o.price === null ? [] : [o.price]));
  const bounds = prices.length ? priceBounds(prices) : { min: 0, max: 0, step: 1 };
  const priced = limit.min !== null || limit.max !== null;
  const currency = offers[0]?.currency ?? 'TWD';
  // A price beside an option should respect all filters except that option's own group.
  const withoutAirline = { ...filters, airline: '', carriers: 'any' as const };
  const matching = offers.filter((o) => matchesLeg(o, withoutAirline));
  const fromHere = (o: FlightOffer) =>
    !chosenEnds.origin.length || chosenEnds.origin.includes(flownRoute(o).origin);
  const toThere = (o: FlightOffer) =>
    !chosenEnds.destination.length || chosenEnds.destination.includes(flownRoute(o).destination);
  const byAirline = (o: FlightOffer) =>
    (!airline || o.airlines.includes(airline)) && matchesCarriers(o, carriers);
  const routes = matching.filter((o) => fromHere(o) && toThere(o));
  const lowestFare = (fits: (o: FlightOffer) => boolean) => {
    const flights = routes.filter(fits);
    if (!flights.length) return '無符合航班';
    const price = Math.min(...flights.map((o) => o.price ?? Infinity));
    return Number.isFinite(price) ? formatPrice(price, currency) : '未提供';
  };
  const departureSlot = (o: FlightOffer) =>
    getDepartureTimeSlot(o.segments[0]?.departureTime ?? '');
  const visible = routes
    .filter(byAirline)
    .sort((a, b) => {
      const pinned = Number(stars.isStarred(b)) - Number(stars.isStarred(a));
      if (pinned) return pinned;
      if (slot === 'prefer_redeye') {
        const priority =
          Number(departureSlot(b) === 'redeye') - Number(departureSlot(a) === 'redeye');
        if (priority) return priority;
      }
      if (sort === 'best' && a.isBest !== b.isBest) return a.isBest ? -1 : 1;
      if (sort === 'duration') return a.totalDurationMinutes - b.totalDurationMinutes;
      if (sort === 'departure')
        return (a.segments[0]?.departureTime ?? '').localeCompare(
          b.segments[0]?.departureTime ?? '',
        );
      return (a.price ?? Infinity) - (b.price ?? Infinity);
    });
  const lowest = Math.min(...visible.map((o) => o.price ?? Infinity));
  const cards = visible.filter((o, i) => i < shown || o.id === selected?.id);
  const more = visible.length > shown;
  // The marker reaches one screen above the end, so the next flights are there before it is.
  useEffect(() => {
    if (!more || !end.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setShown((count) => count + cardsAtOnce);
    });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [more, shown]);
  function reset() {
    change({ stops: 'all', airline: '', carriers: 'any', limit: noLimit, ends: allAirports });
    setSlot('all');
  }
  const applied = stops !== 'all' || airline || carriers !== 'any' || slot !== 'all' || priced ||
    chosenEnds.origin.length || chosenEnds.destination.length;
  return (
    <>
      <div className="leg-settings">
        <div className="filter-heading">
          <span className="setting-label">篩選<span className="filter-extra">與排序</span></span>
          <div className="filter-actions">
            <button type="button" className="clear-filters" disabled={!applied} aria-label="重設篩選條件" onClick={reset}>
              <RotateCcw size={14} aria-hidden="true" />重設
            </button>
            <button
              type="button"
              className="filter-toggle"
              aria-label={expanded ? '收合篩選與排序' : '展開篩選與排序'}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <ChevronDown size={17} aria-hidden="true" />
            </button>
          </div>
          <div className="filters" role="group" aria-label="篩選與排序">
            <FilterMenu
              label="出發時段"
              text={slotName(slot)}
              active={slot !== 'all'}
              choices={Object.entries(periods).map(([value, text]) => ({
                value: value as NamedSlot,
                text,
              }))}
              chosen={slot as NamedSlot}
              onChoose={setSlot}
              custom={{
                range: slotRange(slot),
                bounds: { min: 0, max: day, step: 30 },
                format: ([from, to]) => timeRange(from, to),
                onRange: ([from, to]) => setSlot(toSlot(from, to)),
              }}
            />
            <FilterMenu
              label="轉機次數"
              text={stopLimits[stops]}
              active={stops !== 'all'}
              choices={(Object.keys(stopLimits) as StopLimit[]).map((value) => ({
                value,
                text: stopLimits[value],
              }))}
              chosen={stops}
              onChoose={(stops) => change({ stops })}
            />
            <FilterMenu
              label="航空公司"
              text={airline || (carriers === 'any' ? '所有航空公司' : carrierLimits[carriers])}
              active={!!airline || carriers !== 'any'}
              disabled={!loaded}
              choices={[
                { value: '@any', text: '所有航空公司' },
                ...(['full', 'low'] as const).map((limit) => ({
                  value: '@' + limit,
                  text: carrierLimits[limit],
                  note: lowestFare((o) => matchesCarriers(o, limit)),
                })),
                ...airlines.map((name) => ({
                  value: name,
                  text: name,
                  note: lowestFare((o) => o.airlines.includes(name)),
                })),
              ]}
              chosen={airline || '@' + carriers}
              onChoose={(value) => change(value.startsWith('@')
                ? { airline: '', carriers: value.slice(1) as CarrierLimit }
                : { airline: value, carriers: 'any' })}
            />
            <FilterMenu
              label="票價"
              text={priceLabel(limit, currency)}
              active={priced}
              disabled={!prices.length}
              choices={[
                { value: 0, text: '不限票價' },
                ...priceSteps(prices).map((max) => ({
                  value: max,
                  text: priceLabel({ min: null, max }, currency),
                })),
              ]}
              chosen={limit.min === null ? (limit.max ?? 0) : undefined}
              onChoose={(max) => setLimit({ min: null, max: max || null })}
              custom={{
                range: [
                  Math.max(limit.min ?? bounds.min, bounds.min),
                  Math.min(limit.max ?? bounds.max, bounds.max),
                ],
                bounds,
                format: ([min, max]) => priceLabel({ min, max }, currency),
                onRange: ([min, max]) =>
                  setLimit({
                    min: min > bounds.min ? min : null,
                    max: max < bounds.max ? max : null,
                  }),
              }}
            />
            <FilterMenu
              label="排序方式"
              text={sorts[sort]}
              choices={(Object.keys(sorts) as SortOption[]).map((value) => ({
                value,
                text: sorts[value],
              }))}
              chosen={sort}
              onChoose={(sort) => change({ sort })}
            />
          </div>
        </div>
        {choosable &&
          (['origin', 'destination'] as const).map(
            (end) =>
              areas?.[end] && (
                <div className="setting-row" key={end}>
                  <span className="setting-label">{end === 'origin' ? '出發地' : '目的地'}</span>
                  <AirportChips
                    end={end}
                    offers={offers}
                    matching={matching.filter(byAirline).filter(end === 'origin' ? toThere : fromHere)}
                    value={chosenEnds[end]}
                    opposite={chosenEnds[end === 'origin' ? 'destination' : 'origin']}
                    remaining={remaining}
                    used={
                      previous && flownRoute(previous)[end === 'origin' ? 'destination' : 'origin']
                    }
                    onChange={(code) => {
                      const current = chosenEnds[end];
                      const add = !!code && !current.includes(code);
                      const next = !code ? [] : add ? [...current, code] : current.filter((c) => c !== code);
                      change({ ends: { ...chosenEnds, [end]: next } });
                      if (add) onAirport?.(end, code, chosenEnds[end === 'origin' ? 'destination' : 'origin']);
                    }}
                  />
                </div>
              ),
          )}
      </div>
      {status}
      <div
        className="flight-list"
        ref={list}
        tabIndex={loaded ? 0 : undefined}
        aria-label="航班清單"
      >
        {!loaded
          ? children
          : !visible.length && (
              <div className="empty" role="status">
                沒有符合條件的航班
                <br />
                <button className="text-action" onClick={reset}>
                  清除篩選
                </button>
              </div>
            )}
        {cards.map((o) => (
          <FlightCard
            key={searchKey + o.id}
            offer={o}
            starred={stars.isStarred(o)}
            starDisabled={stars.saving || starUnavailable}
            onToggleStar={stars.toggle}
            adults={adults}
            previous={previous}
            previousDestination={previousDestination}
            fallbackOrigin={leg.origin}
            showAirportNames={showAirportNames}
            isSelected={selected?.id === o.id}
            lowest={o.price === lowest}
            onSelect={onSelect}
          />
        ))}
        {more && <div className="more-flights" ref={end} aria-hidden="true" />}
      </div>
    </>
  );
}
