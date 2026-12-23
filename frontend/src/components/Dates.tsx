import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { addDaysToDate, addDaysToIso, formatDateShortWithWeekday } from '../utils/format';

interface Props {
  date: string;
  min?: string;
  end?: string;
  onSelect: (date: string, returning: boolean) => void;
}

function monthStart(date: string, offset = 0) {
  const day = new Date(date);
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + offset, 1))
    .toISOString()
    .slice(0, 10);
}

export function Dates({ date, end, min = addDaysToIso(0), onSelect }: Props) {
  const [part, setPart] = useState<0 | 1 | null>(null);
  const [month, setMonth] = useState(monthStart(date));
  const container = useRef<HTMLDivElement>(null);
  const returning = part === 1;
  const earliest = returning ? date : min;
  const values = end ? [date, end] : [date];
  const labels = end ? ['去程日期', '回程日期'] : ['出發日期'];

  useEffect(() => {
    if (part === null) return;
    container.current?.querySelector('.calendar')?.scrollIntoView({ block: 'nearest' });
    const outside = (e: PointerEvent) => {
      if (!container.current?.contains(e.target as Node)) setPart(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [part, month]);

  function choose(day: string) {
    onSelect(day, returning);
    if (!returning && end) {
      setMonth(monthStart(day));
      setPart(1);
    } else setPart(null);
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
          onClick={() => {
            setPart(part === i ? null : i === 0 ? 0 : 1);
            setMonth(monthStart(day));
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
        <section className="popover calendar" aria-label="日期選擇">
          <div className="calendar-heading">
            <strong aria-live="polite">選擇{labels[part]}</strong>
            <button
              type="button"
              className="icon"
              onClick={() => setPart(null)}
              aria-label="關閉日曆"
            >
              <X size={18} />
            </button>
          </div>
          <div className="calendar-nav">
            <button
              type="button"
              className="icon"
              aria-label="上個月"
              disabled={month <= monthStart(earliest)}
              onClick={() => setMonth(monthStart(month, -1))}
            >
              <ChevronLeft size={18} />
            </button>
            <strong>
              {month.slice(0, 4)} 年 {Number(month.slice(5, 7))} 月
            </strong>
            <button
              type="button"
              className="icon"
              aria-label="下個月"
              onClick={() => setMonth(monthStart(month, 1))}
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="calendar-grid">
            {Array.from('日一二三四五六', (d) => (
              <span key={d}>{d}</span>
            ))}
            {Array.from({ length: new Date(month).getUTCDay() }, (_, i) => (
              <span key={i} />
            ))}
            {Array.from(
              { length: new Date(Date.parse(monthStart(month, 1)) - 86400000).getUTCDate() },
              (_, i) => {
                const day = addDaysToDate(month, i);
                return (
                  <button
                    type="button"
                    key={day}
                    aria-label={day}
                    aria-pressed={values.includes(day)}
                    disabled={day < earliest}
                    className={end && day > date && day < end ? 'within' : ''}
                    onClick={() => choose(day)}
                  >
                    {i + 1}
                  </button>
                );
              },
            )}
          </div>
        </section>
      )}
    </div>
  );
}
