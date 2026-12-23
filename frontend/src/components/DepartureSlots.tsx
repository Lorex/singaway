import { Clock3, MoonStar, ChevronDown } from 'lucide-react';
import { periods, presets, slotChange } from '../utils/journey';
import type { TimeSlot } from '../utils/format';
import type { SearchFormValues } from './SearchForm';

const presetHints: Record<string, string> = {
  盡量紅眼: '凌晨起飛的班機排在前面，保留其他班機',
  只要紅眼: '只顯示當地凌晨 00–06 起飛的班機',
  不要鳥時段: '去程排除 18:00–23:59 起飛，回程排除 06:00–11:59 起飛',
};

export function DepartureSlots({
  values,
  onChange,
}: {
  values: SearchFormValues;
  onChange: (v: SearchFormValues) => void;
}) {
  const count =
    values.tripType === 'round_trip'
      ? 2
      : values.tripType === 'multi_city'
        ? values.multiLegs.length
        : 1;
  return (
    <div className="departure-slots">
      {Array.from({ length: count }, (_, i) => {
        const label =
          values.tripType === 'multi_city'
            ? '第 ' + (i + 1) + ' 段'
            : count === 1
              ? '出發'
              : i
                ? '回程'
                : '去程';
        const current = values.slots?.[i] ?? 'all';
        const Icon = current === 'redeye' || current === 'prefer_redeye' ? MoonStar : Clock3;
        return (
          <label key={i} className="choice">
            <Icon size={15} />
            {label}
            <select
              aria-label={label + '時段'}
              value={current}
              onChange={(e) => onChange(slotChange(values, i, e.target.value as TimeSlot))}
            >
              {Object.entries(periods).map(([k, n]) => (
                <option value={k} key={k}>
                  {k === 'all' ? '不限時段' : n}
                </option>
              ))}
            </select>
            <ChevronDown size={13} />
          </label>
        );
      })}
      {values.tripType === 'round_trip' && (
        <div className="time-presets">
          {Object.entries(presets).map(([name, slots]) => {
            const active = slots.every((slot, i) => slot === values.slots?.[i]);
            return (
              <button
                key={name}
                type="button"
                aria-pressed={active}
                title={presetHints[name]}
                onClick={() => onChange({ ...values, slots: active ? [] : slots })}
              >
                {name.endsWith('紅眼') && <MoonStar size={14} />}
                {name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
