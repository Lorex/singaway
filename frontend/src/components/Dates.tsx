import { usePopup } from './usePopup';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { monthDays, monthStart, openingMonth, tripDays, tripRange } from '../utils/calendar';
import { addDaysToDate, addDaysToIso, formatDateShortWithWeekday } from '../utils/format';

interface Props {
  date: string;
  min?: string;
  max?: string;
  end?: string;
  onSelect: (date: string, returning: boolean) => void;
}

/** Room for two months side by side. */
const wideScreen = matchMedia('(min-width: 760px)');
const watchScreen = (update: () => void) => {
  wideScreen.addEventListener('change', update);
  return () => wideScreen.removeEventListener('change', update);
};

export function Dates({ date, end, min = addDaysToIso(0), max, onSelect }: Props) {
  const [part, setPart] = useState<0 | 1 | null>(null);
  const [month, setMonth] = useState(monthStart(date));
  const [hover, setHover] = useState<string>();
  const trigger = useRef<HTMLButtonElement>(null);
  const calendar = useRef<HTMLElement>(null);
  const months = useSyncExternalStore(watchScreen, () => wideScreen.matches) ? 2 : 1;
  const [focusedDay, setFocusedDay] = useState(date);
  const [moveTo, setMoveTo] = useState<string>();
  const returning = part === 1;
  const earliest = returning ? date : min;
  const values = end ? [date, end] : [date];
  const startDay = month < earliest ? earliest : month;
  const tabDay = focusedDay >= startDay && focusedDay < monthStart(month, months)
    ? focusedDay : startDay;
  const labels = end ? ['去程日期', '回程日期'] : ['出發日期'];
  const { from, to } = tripRange(date, end, returning, hover);

  const close = () => {
    setPart(null);
    trigger.current?.focus({ preventScroll: true });
  };
  usePopup(part !== null, trigger, calendar, () => setPart(null), 'end');
  useLayoutEffect(() => {
    if (!moveTo) return;
    calendar.current?.querySelector<HTMLButtonElement>('[aria-label="' + moveTo + '"]')?.focus();
    setMoveTo(undefined);
  }, [moveTo]);

  function open(next: 0 | 1, button: HTMLButtonElement) {
    trigger.current = button;
    setHover(undefined);
    setFocusedDay(values[next]);
    setMonth(openingMonth(values[next], date, months));
    setPart(part === next ? null : next);
  }

  function moveDay(day: string, offset: number) {
    const next = addDaysToDate(day, offset);
    if (next < earliest || (max && next > max)) return;
    if (next < month || next >= monthStart(month, months)) setMonth(monthStart(next));
    setMoveTo(next);
  }

  function choose(day: string) {
    onSelect(day, returning);
    setHover(undefined);
    if (!returning && end) setPart(1);
    else close();
  }

  return (
    <div className="dates">
      {values.map((day, i) => (
        <button
          key={i}
          type="button"
          className="field"
          aria-expanded={part === i}
          onClick={(e) => {
            open(i === 0 ? 0 : 1, e.currentTarget);
            if (!e.detail) setMoveTo(day);
          }}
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
          popover="manual" ref={calendar} className="popover calendar"
          aria-label="日期選擇"
        >
          <div className="calendar-heading">
            <strong aria-live="polite">選擇{labels[part]}</strong>
            {end && <span>共 {tripDays(from, to)} 天</span>}
            <button
              type="button"
              className="icon"
              onClick={close}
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
              disabled={!!max && monthStart(month, months) > max}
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
                      tabIndex={day === tabDay ? 0 : -1}
                      aria-label={day}
                      aria-pressed={values.includes(day)}
                      disabled={day < earliest || (!!max && day > max)}
                      onKeyDown={(event) => {
                        const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 7, ArrowUp: -7 }[event.key];
                        if (!offset) return;
                        event.preventDefault();
                        moveDay(day, offset);
                      }}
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
                      onFocus={() => { setFocusedDay(day); setHover(day); }}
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
