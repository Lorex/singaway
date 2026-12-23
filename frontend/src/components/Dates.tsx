import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { monthDays, monthStart, openingMonth, tripDays, tripRange } from '../utils/calendar';
import { addDaysToIso, formatDateShortWithWeekday } from '../utils/format';

interface Props {
  date: string;
  min?: string;
  end?: string;
  onSelect: (date: string, returning: boolean) => void;
}

/** Room for two months side by side. */
const wideScreen = matchMedia('(min-width: 760px)');
const watchScreen = (update: () => void) => {
  wideScreen.addEventListener('change', update);
  return () => wideScreen.removeEventListener('change', update);
};

export function Dates({ date, end, min = addDaysToIso(0), onSelect }: Props) {
  const [part, setPart] = useState<0 | 1 | null>(null);
  const [month, setMonth] = useState(monthStart(date));
  const [hover, setHover] = useState<string>();
  const [fromLeft, setFromLeft] = useState(false);
  const months = useSyncExternalStore(watchScreen, () => wideScreen.matches) ? 2 : 1;
  const container = useRef<HTMLDivElement>(null);
  const returning = part === 1;
  const earliest = returning ? date : min;
  const values = end ? [date, end] : [date];
  const labels = end ? ['去程日期', '回程日期'] : ['出發日期'];
  const { from, to } = tripRange(date, end, returning, hover);

  useEffect(() => {
    if (part === null) return;
    container.current?.querySelector('.calendar')?.scrollIntoView({ block: 'nearest' });
    const outside = (e: PointerEvent) => {
      if (!container.current?.contains(e.target as Node)) setPart(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [part, month]);

  function open(next: 0 | 1) {
    setHover(undefined);
    setMonth(openingMonth(values[next], date, months));
    // The calendar lines up with the right edge of the field unless it would leave the screen.
    setFromLeft(container.current!.getBoundingClientRect().right < 690);
    setPart(part === next ? null : next);
  }

  function choose(day: string) {
    onSelect(day, returning);
    setHover(undefined);
    setPart(!returning && end ? 1 : null);
  }

  return (
    <div
      className="dates"
      ref={container}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setPart(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setPart(null);
      }}
    >
      {values.map((day, i) => (
        <button
          key={i}
          type="button"
          className="field"
          aria-expanded={part === i}
          onClick={() => open(i === 0 ? 0 : 1)}
        >
          <span className="field-label">
            <CalendarDays size={17} />
            {labels[i]}
          </span>
          <span className="field-value">
            {Number(day.slice(5, 7))}月{Number(day.slice(8))}日{' '}
            <small>{formatDateShortWithWeekday(day).slice(-2)}</small>
          </span>
        </button>
      ))}
      {part !== null && (
        <section
          className={'popover calendar' + (fromLeft ? ' from-left' : '')}
          aria-label="日期選擇"
        >
          <div className="calendar-heading">
            <strong aria-live="polite">選擇{labels[part]}</strong>
            {end && <span>共 {tripDays(from, to)} 天</span>}
            <button
              type="button"
              className="icon"
              onClick={() => setPart(null)}
              aria-label="關閉日曆"
            >
              <X size={18} />
            </button>
          </div>
          <div className="calendar-months" onPointerLeave={() => setHover(undefined)}>
            <button
              type="button"
              className="icon"
              aria-label="上個月"
              disabled={month <= monthStart(earliest)}
              onClick={() => setMonth(monthStart(month, -1))}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              className="icon"
              aria-label="下個月"
              onClick={() => setMonth(monthStart(month, 1))}
            >
              <ChevronRight size={18} />
            </button>
            {Array.from({ length: months }, (_, i) => monthStart(month, i)).map((shown) => (
              <div key={shown} role="group" aria-labelledby={'month-' + shown}>
                <strong id={'month-' + shown}>
                  {shown.slice(0, 4)} 年 {Number(shown.slice(5, 7))} 月
                </strong>
                <div className="calendar-grid">
                  {Array.from('日一二三四五六', (d) => (
                    <span key={d}>{d}</span>
                  ))}
                  {Array.from({ length: new Date(shown).getUTCDay() }, (_, i) => (
                    <span key={i} />
                  ))}
                  {monthDays(shown).map((day, i) => (
                    <button
                      type="button"
                      key={day}
                      aria-label={day}
                      aria-pressed={values.includes(day)}
                      disabled={day < earliest}
                      className={[
                        day >= from && day <= to && 'within',
                        day === from && 'first',
                        day === to && 'last',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onPointerEnter={(e) => {
                        if (e.pointerType === 'mouse') setHover(day);
                      }}
                      onFocus={() => setHover(day)}
                      onClick={() => choose(day)}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
