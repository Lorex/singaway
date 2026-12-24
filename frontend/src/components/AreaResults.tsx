import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, LoaderCircle } from 'lucide-react';
import type { FlightOffer } from '../types/flight';
import { airportFares, type AreaProgress } from '../utils/areaSearch';
import { flownRoute } from '../utils/flightPlan';
import { formatPrice } from '../utils/format';
import { canFly, shortAirport } from '../utils/places';

/** Show the best fare per airport for any of the airports selected at the other end. */
export function AirportChips({
  end,
  offers,
  matching,
  value,
  used,
  opposite,
  remaining,
  onChange,
}: {
  end: 'origin' | 'destination';
  offers: FlightOffer[];
  matching: FlightOffer[];
  value: string[];
  /** The airport of the flight chosen for the other way. */
  used?: string;
  opposite: string[];
  remaining?: Set<string>;
  onChange: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(row.current!.parentElement!);
    return () => observer.disconnect();
  }, []);

  const fares = airportFares(matching, end);
  // Unsearched routes must remain reachable even when no flight has been found yet.
  const pending = new Set<string>();
  for (const pair of remaining ?? []) {
    const [a, b] = [pair.slice(0, 3), pair.slice(3)];
    const other = end === 'origin' ? b : a;
    if (!opposite.length || opposite.includes(other)) pending.add(end === 'origin' ? a : b);
  }
  const available = new Set(fares.map(({ code }) => code));
  const codes = new Set([...offers.map((o) => flownRoute(o)[end]), ...pending, ...value]);
  for (const code of codes) {
    if (code && !available.has(code) &&
        (value.includes(code) || !opposite.length || opposite.some((other) => canFly(code, other))))
      fares.push({ code, price: null });
  }
  // Keep all selected airports and the outbound match visible when folded.
  const others = fares.filter(({ code }) => !value.includes(code) && code !== used);
  // Leave room for the outbound label alongside the price.
  const budget = width < 320 ? 2 : width < 420 ? 3 : width < 600 ? 4 : width < 900 ? 5 : 6;
  const limit = used && available.has(used) && width < 1050 ? budget - 1 : budget;
  const pinned = fares.length - others.length;
  const more = new Set(others.slice(Math.max(0, limit - pinned)));

  function chip({ code, price }: (typeof fares)[number]) {
    const note = available.has(code) ? '未提供' : pending.has(code) ? '待補查' : '無符合航班';
    return (
      <button
        type="button"
        key={code}
        aria-pressed={value.includes(code)}
        onClick={() => onChange(code)}
      >
        <b>{shortAirport(code)}</b>
        {code === used && (end === 'origin' ? '（去程抵達）' : '（去程出發）')}{' '}
        {price === null ? note : formatPrice(price, offers[0].currency)}
      </button>
    );
  }

  const label = end === 'origin' ? '出發機場' : '抵達機場';
  return (
    <div className="airport-picker" role="group" aria-label={label}>
      <div className="airport-chips" ref={row}>
        <button type="button" aria-pressed={!value.length} onClick={() => onChange('')}>
          <b>全部</b>
        </button>
        {fares.filter((fare) => open || !more.has(fare)).map(chip)}
      </div>
      {more.size > 0 && (
        <button
          type="button"
          className="fold"
          aria-label={(open ? '收合' : '展開更多') + label}
          aria-expanded={open}
          onClick={() => {
            if (row.current) row.current.scrollTop = 0;
            setOpen(!open);
          }}
        >
          <ChevronDown size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** How much of the area has been searched. */
export function AreaStatus({
  waiting,
  failure,
  done,
  total,
  closer,
  remaining,
  capped,
  both,
  retry,
}: AreaProgress & {
  both: boolean;
  retry: () => void;
}) {
  const unit = both ? ' 條航線' : ' 座機場';
  const incomplete = !!remaining?.size && (!failure || capped);
  if (!closer && !waiting && !failure && !incomplete) return null;
  return (
    <p className="area-status" role="status">
      {closer ? (
        <>
          <LoaderCircle className="spin" size={14} aria-hidden="true" />
          正在補查{shortAirport(closer)}的所有航班
        </>
      ) : waiting > 0 ? (
        <>
          <LoaderCircle className="spin" size={14} aria-hidden="true" />
          已查 {done}／{total}
          {unit}，陸續更新中
        </>
      ) : (
        <>
          已查 {done}／{total}
          {unit}
          {incomplete && (
            <>。{capped && '已達 60 次上限，'}還有 {remaining.size} 條航線未查完，可點機場補查{!failure && '。'}</>
          )}
          {failure && (
            <>
              。其餘查詢失敗：{failure}
              <button type="button" className="text-action" onClick={retry}>
                重試
              </button>
            </>
          )}
        </>
      )}
    </p>
  );
}
