import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import { AirportInput } from './AirportInput';
import type { SearchFormValues } from './SearchForm';
import type { MultiCityLeg } from '../types/flight';
import { addDaysToIso } from '../utils/format';
import { editLeg } from '../utils/journey';
import { routeCodes } from '../utils/places';
import type { RouteEnd } from '../utils/routeDraft';

const WorldMap = lazy(() => import('./WorldMap'));

interface Props {
  values: SearchFormValues;
  legs: MultiCityLeg[];
  index: number;
  label: string;
  onClose: () => void;
  onSave: (next: SearchFormValues) => void;
}

export function LegEditor({ values, legs, index, label, onClose, onSave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [leg, change] = useState(
    legs[index] ?? {
      origin: legs.at(-1)!.destination,
      destination: legs[0].origin,
      date: legs.at(-1)!.date,
    },
  );
  const multi = values.tripType === 'multi_city';
  const min = legs[index - 1]?.date ?? addDaysToIso(0);
  const max = legs[index + 1]?.date;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [map, setMap] = useState<RouteEnd>();
  const roundTrip = values.tripType === 'round_trip';
  // The map shows a round trip from the way out, so the way back is turned around for it.
  const returning = roundTrip && index === 1;
  const turn = <T,>(route: { origin: T; destination: T }) =>
    returning ? { origin: route.destination, destination: route.origin } : route;
  const invalid = !routeCodes(leg.origin, leg.destination);
  return (
    <dialog
      ref={dialog}
      className="leg-editor"
      aria-label={label + '航線與日期'}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) onSave(editLeg(values, index, leg));
        }}
      >
        <header>
          <h2>{label}航線與日期</h2>
          <button type="button" className="icon" aria-label="取消編輯" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="route">
          <AirportInput
            id="edit-origin"
            code={leg.origin}
            areas={!multi}
            onSelect={(origin) => change({ ...leg, origin })}
            onOpenMap={() => setMap(returning ? 'destination' : 'origin')}
          />
          <button
            type="button"
            className="swap icon"
            aria-label="互換出發地與目的地"
            onClick={() => change({ ...leg, origin: leg.destination, destination: leg.origin })}
          >
            <ArrowLeftRight size={17} />
          </button>
          <AirportInput
            id="edit-destination"
            destination
            code={leg.destination}
            areas={!multi}
            onSelect={(destination) => change({ ...leg, destination })}
            onOpenMap={() => setMap(returning ? 'origin' : 'destination')}
          />
        </div>
        <label className="leg-date">
          出發日期
          <input
            required
            type="date"
            value={leg.date}
            min={min}
            max={max}
            onChange={(e) => change({ ...leg, date: e.target.value })}
          />
        </label>
        {invalid ? (
          <p role="alert">出發地和目的地不能相同</p>
        ) : (
          values.tripType === 'round_trip' && (
            <p>修改起訖機場會同步更新{index ? '去程' : '回程'}航線。</p>
          )
        )}
        <footer>
          {multi && legs.length > 2 && index < legs.length && (
            <button
              type="button"
              className="text-action"
              onClick={() =>
                onSave({
                  ...values,
                  multiLegs: legs.filter((_, i) => index !== i),
                  slots: values.slots?.filter((_, i) => index !== i),
                })
              }
            >
              移除此段
            </button>
          )}
          <button type="submit" className="primary" disabled={invalid}>
            套用變更
          </button>
        </footer>
      </form>
      {map && (
        <Suspense fallback={null}>
          <WorldMap
            legs={multi ? Object.assign(legs.slice(), { [index]: leg }) : [turn(leg)]}
            tripType={values.tripType}
            start={{ kind: 'end', leg: multi ? index : 0, end: map }}
            only={multi ? index : 0}
            onApply={(route) => change({ ...leg, ...turn(route[multi ? index : 0]) })}
            onClose={() => setMap(undefined)}
          />
        </Suspense>
      )}
    </dialog>
  );
}
