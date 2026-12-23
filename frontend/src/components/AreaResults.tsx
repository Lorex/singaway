import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { FlightOffer } from '../types/flight';
import { airportFares, type AreaProgress } from '../utils/areaSearch';
import { flownRoute } from '../utils/flightPlan';
import { formatPrice } from '../utils/format';
import { shortAirport } from '../utils/places';

const shownFirst = 6;

/** The airports found in an area with their lowest fares. Choosing one narrows the list. */
export function AirportChips({
  end,
  offers,
  value,
  used,
  onChange,
}: {
  end: 'origin' | 'destination';
  offers: FlightOffer[];
  value: string;
  /** The airport of the flight chosen for the other way. */
  used?: string;
  onChange: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const fares = airportFares(offers, end);
  const folded = !open && fares.length > shownFirst + 1;
  const shown = folded
    ? fares.filter((f, i) => i < shownFirst || f.code === value || f.code === used)
    : fares;
  return (
    <div className="airport-chips" role="group" aria-label={end === 'origin' ? '出發機場' : '抵達機場'}>
      <button type="button" aria-pressed={!value} onClick={() => onChange('')}>
        {end === 'origin' ? '全部出發地' : '全部目的地'}
      </button>
      {shown.map(({ code, price }) => (
        <button
          type="button"
          key={code}
          aria-pressed={code === value}
          onClick={() => onChange(code === value ? '' : code)}
        >
          <b>{shortAirport(code)}</b>
          {code === used && '（同去程）'} {formatPrice(price, offers[0].currency)}
        </button>
      ))}
      {fares.length > shownFirst + 1 && (
        <button type="button" className="fold" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? '收合' : `還有 ${fares.length - shown.length} 座`}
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
