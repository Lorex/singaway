import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { FlightOffer, MultiCityLeg, SortOption } from '../types/flight';
import { periods } from '../utils/journey';
import {
  formatPrice,
  getDepartureTimeSlot,
  matchesDepartureSlot,
  type TimeSlot,
} from '../utils/format';
import type { useFlightStars } from './useFlightStars';
import { FlightCard } from './FlightCard';
import { AirportChips } from './AreaResults';
import { flownRoute } from '../utils/flightPlan';

interface Props {
  offers?: FlightOffer[];
  /** Which ends are a whole area, to choose among their airports. */
  areas?: { origin: boolean; destination: boolean };
  /** Called with the airports chosen among them. */
  onAirport?: (ends: { origin: string; destination: string }) => void;
  status?: ReactNode;
  stars: ReturnType<typeof useFlightStars>;
  starUnavailable?: boolean;
  searchKey: string;
  children: ReactNode;
  previous?: FlightOffer;
  previousDestination?: string;
  leg: MultiCityLeg;
  direct: boolean;
  adults: number;
  slot: TimeSlot;
  setSlot: (v: TimeSlot) => void;
  selected?: FlightOffer;

  onSelect: (offer: FlightOffer) => void;
}

/** A popular route has hundreds of flights, too many to draw at once. */
const cardsAtOnce = 40;

export function FilterBar({
  previous,
  previousDestination,
  offers = [],
  areas,
  onAirport,
  status,
  stars,
  starUnavailable,
  searchKey,
  children,
  leg,
  direct,
  adults,
  slot,
  setSlot,
  selected,

  onSelect,
}: Props) {
  const [open, setOpen] = useState(false);
  const [stops, setStops] = useState(direct ? 'direct' : 'all');
  const [airlineSetting, setAirline] = useState('');
  const [sort, setSort] = useState<SortOption>('price');

  const [limitSetting, setLimitSetting] = useState<{ key: string; value: number | null }>();
  const limit = limitSetting?.key === searchKey ? limitSetting.value : null;
  const setLimit = (value: number | null) => setLimitSetting({ key: searchKey, value });
  const list = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(cardsAtOnce);
  const loaded = offers.length > 0;
  const [ends, setEnds] = useState({ key: searchKey, origin: '', destination: '' });
  const chosenEnds = ends.key === searchKey ? ends : { origin: '', destination: '' };
  const airlines = Array.from(new Set(offers.flatMap((o) => o.airlines)));
  const airline = airlines.includes(airlineSetting) ? airlineSetting : '';
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
    setShown(cardsAtOnce);
  }, [searchKey, loaded, stops, airline, slot, limit, sort, chosenEnds.origin, chosenEnds.destination]);

  const prices = offers.flatMap((o) => (o.price === null ? [] : [o.price]));
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const departureSlot = (o: FlightOffer) =>
    getDepartureTimeSlot(o.segments[0]?.departureTime ?? '');
  const flies = (o: FlightOffer) =>
    (!chosenEnds.origin || flownRoute(o).origin === chosenEnds.origin) &&
    (!chosenEnds.destination || flownRoute(o).destination === chosenEnds.destination);
  const visible = offers
    .filter(
      (o) =>
        flies(o) &&
        (stops === 'all' || o.stops <= (stops === 'direct' ? 0 : 1)) &&
        (!airline || o.airlines.includes(airline)) &&
        (limit === null || (o.price !== null && o.price <= limit)) &&
        matchesDepartureSlot(slot, departureSlot(o)),
    )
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
  function reset() {
    setStops('all');
    setAirline('');
    setSlot('all');
    setLimit(null);
    setEnds({ key: searchKey, origin: '', destination: '' });
  }
  const filtered = stops !== 'all' || airline || slot !== 'all' || limit !== null;
  return (
    <>
      <div className="filters" role="group" aria-label="篩選與排序">
        <select
          aria-label="出發時段"
          value={slot}
          onChange={(e) => setSlot(e.target.value as TimeSlot)}
        >
          {Object.entries(periods).map(([k, n]) => (
            <option value={k} key={k}>
              {n}
            </option>
          ))}
        </select>
        <select
          aria-label="排序方式"
          value={sort}
          onChange={(e) => setSort(e.target.value as SortOption)}
        >
          <option value="price">價格最低</option>
          <option value="duration">飛行時間最短</option>
          <option value="departure">最早出發</option>
          <option value="best">推薦優先</option>
        </select>

        <button
          type="button"
          aria-label="更多篩選條件"
          title="轉機、航空公司與票價"
          aria-expanded={open}
          className={filtered ? 'more-filters active' : 'more-filters'}
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal size={16} />
          {filtered && <i />}
        </button>
      </div>
      {open && (
        <div className="extra-filters">
          <select aria-label="轉機次數" value={stops} onChange={(e) => setStops(e.target.value)}>
            <option value="all">不限轉機</option>
            <option value="direct">只看直飛</option>
            <option value="one">最多轉機一次</option>
          </select>
          <select
            disabled={!loaded}
            aria-label="航空公司"
            value={airline}
            onChange={(e) => setAirline(e.target.value)}
          >
            <option value="">所有航空公司</option>
            {airlines.map((a) => (
              <option key={a} value={a}>
                {a} ·{' '}
                {formatPrice(
                  offers
                    .filter((o) => o.airlines.includes(a))
                    .reduce<number | null>(
                      (best, o) => (o.price === null ? best : Math.min(best ?? Infinity, o.price)),
                      null,
                    ),
                  offers[0].currency,
                )}
              </option>
            ))}
          </select>
          <div className="limits">
            {' '}
            {min < max && (
              <label>
                票價上限
                <input
                  type="range"
                  aria-label="票價上限"
                  min={min}
                  max={max}
                  value={limit ?? max}
                  onChange={(e) => setLimit(+e.target.value)}
                />
                <span>{formatPrice(limit ?? max, offers[0].currency)}</span>
              </label>
            )}
            {filtered && (
              <button
                className="text-action"
                aria-label="清除篩選"
                title="清除篩選"
                onClick={reset}
              >
                <RotateCcw size={15} />
              </button>
            )}
          </div>
        </div>
      )}
      {loaded &&
        (['origin', 'destination'] as const).map(
          (end) =>
            areas?.[end] && (
              <AirportChips
                key={end}
                end={end}
                offers={offers}
                value={chosenEnds[end]}
                used={
                  previous && flownRoute(previous)[end === 'origin' ? 'destination' : 'origin']
                }
                onChange={(code) => {
                  const next = { ...chosenEnds, key: searchKey, [end]: code };
                  setEnds(next);
                  onAirport?.(next);
                }}
              />
            ),
        )}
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
              <div className="empty">
                沒有符合條件的航班
                <br />
                <button className="text-action" onClick={reset}>
                  清除篩選
                </button>
              </div>
            )}
        {visible.filter((o, i) => i < shown || o.id === selected?.id).map((o) => (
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
            named={areas}
            isSelected={selected?.id === o.id}
            lowest={o.price === lowest}
            onSelect={onSelect}
          />
        ))}
        {visible.length > shown && (
          <button className="text-action more-flights" onClick={() => setShown(shown + cardsAtOnce)}>
            再顯示 {Math.min(cardsAtOnce, visible.length - shown)} 班，共 {visible.length} 班
          </button>
        )}
      </div>
    </>
  );
}
