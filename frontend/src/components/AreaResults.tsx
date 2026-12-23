import { useLayoutEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { FlightOffer } from '../types/flight';
import { airportFares, type AreaProgress } from '../utils/areaSearch';
import { flownRoute } from '../utils/flightPlan';
import { formatPrice } from '../utils/format';
import { canFly, shortAirport } from '../utils/places';

/** The airports found in an area with their lowest fares. Choosing one narrows the list. */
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
  value: string;
  /** The airport of the flight chosen for the other way. */
  used?: string;
  opposite: string;
  remaining?: Set<string>;
  onChange: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(row.current!);
    return () => observer.disconnect();
  }, []);

  const fares = airportFares(matching, end);
  // Unsearched routes must remain reachable even when no flight has been found yet.
  const pending = new Set<string>();
  for (const pair of remaining ?? []) {
    const [a, b] = [pair.slice(0, 3), pair.slice(3)];
    const other = end === 'origin' ? b : a;
    if (!opposite || opposite === other) pending.add(end === 'origin' ? a : b);
  }
  const available = new Set(fares.map(({ code }) => code));
  const codes = new Set([...offers.map((o) => flownRoute(o)[end]), ...pending, value]);
  for (const code of codes) {
    if (code && !available.has(code) && (!opposite || canFly(code, opposite)))
      fares.push({ code, price: null });
  }
  // Keep the chosen airport and the outbound match in view even on a phone.
  const others = fares.filter(({ code }) => code !== value && code !== used);
  // Leave room for the outbound label alongside the price.
  const budget = width < 420 ? 3 : width < 600 ? 4 : width < 900 ? 5 : 6;
  const limit = used && available.has(used) && width < 1050 ? budget - 1 : budget;
  const hidden = fares.length > limit + 1 ? fares.length - limit : 0;
  const more = new Set(others.slice(others.length - hidden));

  function chip({ code, price }: (typeof fares)[number]) {
    const note = available.has(code) ? '未提供' : pending.has(code) ? '待補查' : '無符合航班';
    return (
      <button
        type="button"
        key={code}
        aria-pressed={code === value}
        onClick={() => onChange(code === value ? '' : code)}
      >
        <b>{shortAirport(code)}</b>
        {code === used && (end === 'origin' ? '（去程抵達）' : '（去程出發）')}{' '}
        {price === null ? note : formatPrice(price, offers[0].currency)}
      </button>
    );
  }

  // A single keyed list keeps focus when a newly selected airport moves up.
  const buttons = fares.filter((fare) => !more.has(fare)).map(chip);
  if (more.size) {
    buttons.push(
      <button
        key="fold"
        type="button"
        className="fold"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? '收合' : `還有 ${more.size} 座`}
      </button>,
    );
    if (open) buttons.push(...Array.from(more, chip));
  }
  return (
    <div
      ref={row}
      className="airport-chips"
      role="group"
      aria-label={end === 'origin' ? '出發機場' : '抵達機場'}
    >
      <button type="button" aria-pressed={!value} onClick={() => onChange('')}>
        {end === 'origin' ? '全部出發地' : '全部目的地'}
      </button>
      {buttons}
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
  found = [],
  retry,
}: AreaProgress & {
  both: boolean;
  found?: FlightOffer[];
  retry: () => void;
}) {
  const unit = both ? ' 條航線' : ' 座機場';
  const served = new Set(found.map((o) => Object.values(flownRoute(o)).join())).size;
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
          {done < total ? `已查 ${done}／${total}${unit}` : `${total}${unit}全部查完`}
          {served > 0 && `，${served}${both ? ' 條' : ' 座'}有航班`}
          {!!remaining?.size && (!failure || capped) && (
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
