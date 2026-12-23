import { useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Armchair,
  ChevronDown,
  Plus,
  Route,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import type { CabinClass, MultiCityLeg, TripType } from '../types/flight';
import { addDaysToDate, addDaysToIso } from '../utils/format';
import { AirportInput } from './AirportInput';
import { DepartureSlots } from './DepartureSlots';
import type { TimeSlot } from '../utils/format';
import { Dates } from './Dates';

export interface SearchFormValues {
  origin: string;
  destination: string;
  outboundDate: string;
  returnDate: string;
  tripType: TripType;
  multiLegs: MultiCityLeg[];
  adults: number;
  cabinClass: CabinClass;
  returnCabinClass?: CabinClass;
  currency: string;
  direct: boolean;
  slots?: TimeSlot[];
}

export const cabins = {
  economy: '經濟艙',
  premium_economy: '豪華經濟艙',
  business: '商務艙',
  first: '頭等艙',
};
export const tripNames = { round_trip: '來回', one_way: '單程', multi_city: '多航段' };

interface Props {
  values: SearchFormValues;
  onChange: (patch: Partial<SearchFormValues>) => void;
  onSubmit: () => void;
}

export function SearchForm({ values, onChange, onSubmit }: Props) {
  const [error, setError] = useState('');
  const { tripType, multiLegs, origin, destination, outboundDate, returnDate } = values;
  const multi = tripType === 'multi_city';
  const legs = multi ? multiLegs : [{ origin, destination, date: outboundDate }];
  const today = addDaysToIso(0);
  const change = (patch: Partial<SearchFormValues>) => {
    setError('');
    onChange(patch);
  };

  function update(index: number, patch: Partial<MultiCityLeg>) {
    if (!multi) {
      const { date, ...route } = patch;
      change(
        date
          ? {
              outboundDate: date,
              returnDate: date > returnDate ? addDaysToDate(date, 5) : returnDate,
            }
          : route,
      );
      return;
    }
    const next = multiLegs.map((leg) => ({ ...leg }));
    const following = next[index + 1];
    if (
      following &&
      following.origin === next[index].destination &&
      patch.destination &&
      !patch.origin
    ) {
      following.origin = patch.destination;
    }
    Object.assign(next[index], patch);
    for (let i = index + 1; i < next.length; i++) {
      if (next[i].date < next[i - 1].date) next[i].date = next[i - 1].date;
    }
    change({ multiLegs: next });
  }

  function addLeg() {
    const last = multiLegs[multiLegs.length - 1];
    const home = multiLegs[0].origin;
    change({
      multiLegs: [
        ...multiLegs,
        {
          origin: last.destination,
          destination: last.destination !== home ? home : home === 'TPE' ? 'NRT' : 'TPE',
          date: addDaysToDate(last.date, 3),
        },
      ],
    });
  }

  return (
    <form
      className="search-form"
      aria-label="搜尋機票"
      onSubmit={(e) => {
        e.preventDefault();
        const invalid = legs.findIndex((l) => l.origin === l.destination);
        if (invalid !== -1)
          return setError(
            (multi ? '第 ' + (invalid + 1) + ' 段的' : '') + '出發地和目的地不能相同，請更換機場。',
          );
        if (legs.some((l) => l.date < today)) return setError('出發日期已過，請重新選擇日期。');
        onSubmit();
      }}
    >
      <div className="search-options">
        <div className="trip-tabs" role="group" aria-label="行程類型">
          {(
            [
              ['round_trip', ArrowLeftRight],
              ['one_way', ArrowRight],
              ['multi_city', Route],
            ] as const
          ).map(([type, Icon]) => (
            <button
              type="button"
              key={type}
              aria-pressed={tripType === type}
              onClick={() =>
                change({
                  tripType: type,
                  returnCabinClass: type === 'round_trip' ? values.returnCabinClass : undefined,
                })
              }
            >
              <Icon size={17} />
              {tripNames[type]}
            </button>
          ))}
        </div>
        <div className="preferences">
          <label className="choice">
            <UserRound size={17} />
            <select
              value={values.adults}
              aria-label="乘客人數"
              onChange={(e) => change({ adults: Number(e.target.value) })}
            >
              {Array.from({ length: 9 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1} 位成人
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
          <label className="choice">
            <Armchair size={17} />
            <select
              value={values.returnCabinClass ? 'mixed' : values.cabinClass}
              aria-label="艙等"
              onChange={(e) =>
                change({ cabinClass: e.target.value as CabinClass, returnCabinClass: undefined })
              }
            >
              {values.returnCabinClass && (
                <option disabled value="mixed">
                  去 {cabins[values.cabinClass]}／回 {cabins[values.returnCabinClass]}
                </option>
              )}
              {Object.entries(cabins).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
          <label className="direct">
            <input
              type="checkbox"
              checked={values.direct}
              onChange={(e) => change({ direct: e.target.checked })}
            />
            只看直飛
          </label>
        </div>
      </div>
      <div className={multi ? 'plan-grid' : undefined}>
        {legs.map((leg, i) => (
          <div key={i} className={multi ? 'journey-row multi' : 'journey-row'}>
            {multi && <b className="leg-number">第 {i + 1} 段</b>}
            <div className="route">
              <AirportInput
                id={'origin-' + i}
                code={leg.origin}
                onSelect={(origin) => update(i, { origin })}
              />
              <button
                type="button"
                className="swap icon"
                aria-label="互換出發地與目的地"
                onClick={() => update(i, { origin: leg.destination, destination: leg.origin })}
              >
                <ArrowLeftRight size={18} />
              </button>
              <AirportInput
                id={'destination-' + i}
                destination
                code={leg.destination}
                onSelect={(destination) => update(i, { destination })}
              />
            </div>
            <Dates
              date={leg.date}
              end={tripType === 'round_trip' ? returnDate : undefined}
              min={i ? legs[i - 1].date : today}
              onSelect={(date, returning) =>
                returning ? change({ returnDate: date }) : update(i, { date })
              }
            />
            {multi ? (
              <button
                type="button"
                className="icon remove"
                aria-label={'移除第 ' + (i + 1) + ' 段'}
                disabled={legs.length === 2}
                onClick={() =>
                  change({
                    multiLegs: legs.filter((_, j) => i !== j),
                    slots: values.slots?.filter((_, j) => j !== i),
                  })
                }
              >
                <X size={19} />
              </button>
            ) : (
              <Submit />
            )}
          </div>
        ))}
      </div>
      <DepartureSlots values={values} onChange={change} />
      {multi && (
        <div className="multi-actions">
          <button
            type="button"
            className="text-action"
            disabled={legs.length >= 4}
            onClick={addLeg}
          >
            <Plus size={18} />
            新增航段 ({legs.length}/4)
          </button>
          <Submit />
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function Submit() {
  return (
    <button type="submit" className="primary search-button">
      <Search size={22} />
      搜尋航班
    </button>
  );
}
