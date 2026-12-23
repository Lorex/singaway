import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Check, ChevronDown, LockKeyhole, type LucideIcon } from 'lucide-react';
import { usePopup } from './usePopup';

type Range = [number, number];
interface CustomRange {
  range: Range;
  bounds: { min: number; max: number; step: number };
  format: (range: Range) => string;
  onRange: (range: Range) => void;
}

export function FilterMenu<T extends string | number>({
  label, text, icon: Icon, prefix, active, disabled, choices, chosen, onChoose, custom, describedBy,
}: {
  label: string;
  text?: string;
  icon?: LucideIcon;
  prefix?: string;
  active?: boolean;
  disabled?: boolean;
  choices: { value: T; text: string; note?: string; disabled?: boolean }[];
  chosen?: T;
  onChoose: (value: T) => void;
  custom?: CustomRange;
  describedBy?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const selected = choices.findIndex((c) => c.value === chosen);
  const caption = text ?? choices[selected]?.text ?? label;
  const [cursor, setCursor] = useState<number>();
  const open = cursor !== undefined && !disabled;
  const enabled = choices.flatMap((choice, i) => choice.disabled ? [] : [i]);
  const typed = useRef({ query: '', at: 0 });
  const close = () => {
    typed.current = { query: '', at: 0 };
    setCursor(undefined);
  };

  usePopup(!!open, trigger, panel, close);
  useLayoutEffect(() => {
    if (!open) return;
    const option = panel.current?.querySelector<HTMLElement>('[role="option"][tabindex="0"]');
    option?.focus({ preventScroll: true });
    option?.scrollIntoView({ block: 'nearest' });
  }, [open, cursor]);

  function find(prefix: string) {
    const now = Date.now();
    const key = prefix.toLocaleLowerCase();
    const last = typed.current;
    const query = now - last.at < 750 && last.query !== key ? last.query + key : key;
    typed.current = { query, at: now };
    const start = enabled.indexOf(cursor ?? selected) + (query === key ? 1 : 0);
    const match = [...enabled.slice(start), ...enabled.slice(0, start)]
      .find((i) => choices[i].text.toLocaleLowerCase().startsWith(query));
    if (match !== undefined) setCursor(match);
  }
  function walk(e: KeyboardEvent) {
    if (e.key === 'Tab' && e.shiftKey && e.currentTarget === panel.current?.firstElementChild) {
      close();
      trigger.current?.focus({ preventScroll: true });
      e.preventDefault();
      return;
    }
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = ['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 :
      ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 0;
    if (e.key === 'Home') setCursor(enabled[0]);
    else if (e.key === 'End') setCursor(enabled.at(-1));
    else if (step) {
      const index = enabled.indexOf(cursor ?? selected);
      setCursor(index < 0 ? enabled.at(step > 0 ? 0 : -1) :
        enabled[(index + step + enabled.length) % enabled.length]);
    } else if (e.key.length === 1 && e.key !== ' ') find(e.key);
    else return;
    e.preventDefault();
  }
  return (
    <div className="filter-menu" onCompositionEnd={(e) => find(e.data)}>
      <button
        type="button"
        ref={trigger}
        className={active ? 'filter-choice active' : 'filter-choice'}
        aria-label={label + '：' + caption}
        aria-describedby={describedBy}
        aria-haspopup="listbox"
        aria-expanded={!!open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onKeyDown={walk}
        onClick={() => open ? close() : setCursor(enabled.includes(selected) ? selected : enabled[0])}
      >
        {Icon && <Icon size={16} aria-hidden="true" />}
        {prefix && <span className="choice-prefix">{prefix}</span>}
        <span>{caption}</span>
        {disabled ? <LockKeyhole size={14} aria-hidden="true" /> :
          <ChevronDown className="choice-arrow" size={16} aria-hidden="true" />}
      </button>
      {open && (
        <div popover="manual" className={'popover filter-panel' + (custom ? ' wide' : '')} ref={panel}>
          <div className="filter-choices" role="listbox" id={id} aria-label={label} onKeyDown={walk}>
            {choices.map((c, i) => (
              <button
                key={c.value}
                type="button"
                role="option"
                aria-selected={i === selected}
                aria-disabled={c.disabled}
                disabled={c.disabled}
                tabIndex={i === cursor ? 0 : -1}
                onClick={() => {
                  close();
                  trigger.current?.focus({ preventScroll: true });
                  if (c.value !== chosen) onChoose(c.value);
                }}
              >
                <span>{c.text}</span>
                {c.note && <small>{c.note}</small>}
                {c.disabled && <LockKeyhole size={14} aria-hidden="true" />}
                {i === selected && <Check size={16} aria-hidden="true" />}
              </button>
            ))}
          </div>
          {custom && custom.bounds.min < custom.bounds.max && (
            <RangeSlider label={label} selected={selected < 0} {...custom} />
          )}
        </div>
      )}
    </div>
  );
}

function RangeSlider({ label, selected, range, bounds, format, onRange }: CustomRange & { label: string; selected: boolean }) {
  const [draft, setDraft] = useState<Range>();
  const [from, to] = draft ?? range;
  const { min, max, step } = bounds;
  const share = (value: number) => ((value - min) / (max - min)) * 100 + '%';

  function move(next: Range) {
    if (next[0] < next[1]) setDraft(next);
  }
  function commit() {
    if (!draft) return;
    setDraft(undefined);
    onRange(draft);
  }
  const handle = (index: 0 | 1, name: string) => (
    <input
      type="range"
      aria-label={label + name}
      aria-valuetext={format([from, to])}
      min={min}
      max={max}
      step={step}
      value={index ? to : from}
      // Both handles can meet at the right end, where only the lower one can still move.
      style={!index && from > (min + max) / 2 ? { zIndex: 1 } : undefined}
      onChange={(e) => move(index ? [from, +e.target.value] : [+e.target.value, to])}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
    />
  );
  return (
    <div className="range-custom">
      <span>{selected && <Check size={14} aria-label="已選" />} 自訂區間</span>
      <output>{format([from, to])}</output>
      <div
        className="range-track"
        style={{ '--from': share(from), '--to': share(to) } as CSSProperties}
      >
        {handle(0, '下限')}
        {handle(1, '上限')}
      </div>
    </div>
  );
}
