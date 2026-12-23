import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { PlaneLanding, PlaneTakeoff } from 'lucide-react';
import { fetchAirports } from '../api/client';
import type { Airport } from '../types/flight';
import { getCityNameZh } from '../utils/format';

interface Props {
  id: string;
  code: string;
  destination?: boolean;
  onSelect: (code: string) => void;
}

export function AirportInput({ id, code, destination, onSelect }: Props) {
  const [query, setQuery] = useState<string | null>(null);
  const [results, setResults] = useState<Airport[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const open = query !== null;
  const label = destination ? '目的地' : '出發地';
  const Icon = destination ? PlaneLanding : PlaneTakeoff;

  useEffect(() => {
    if (query === null) return;
    let cancelled = false;
    const timer = setTimeout(
      async () => {
        try {
          const airports = await fetchAirports(query);
          if (cancelled) return;
          setResults(airports);
          setStatus('ready');
        } catch {
          if (!cancelled) setStatus('error');
        }
      },
      query ? 140 : 0,
    );
    return () => {
      clearTimeout(timer);
      cancelled = true;
    };
  }, [query]);

  useEffect(() => {
    if (open && results.length)
      document.getElementById(id + '-options')?.scrollIntoView({ block: 'nearest' });
  }, [open, results, id]);

  const search = (term: string) => {
    if (term === query) return;
    setQuery(term);
    setResults([]);
    setStatus('loading');
    setIndex(0);
  };
  const select = (airport: Airport) => {
    onSelect(airport.code);
    input.current?.blur();
  };
  const handleKeys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') input.current?.blur();
    if (e.key === 'Enter') {
      e.preventDefault();
      if (results[index]) select(results[index]);
    }
    if (results.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
      setIndex(next);
      document.getElementById(id + '-' + next)?.scrollIntoView({ block: 'nearest' });
    }
  };

  return (
    <div className={destination ? 'airport destination' : 'airport'}>
      <label className="field">
        <span className="field-label">
          <Icon size={17} />
          {label}
        </span>
        {!open && (
          <span className="field-value">
            <span className="city">{getCityNameZh(code)}</span> <small>{code}</small>
          </span>
        )}
        <input
          ref={input}
          id={id}
          type="text"
          autoComplete="off"
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={id + '-options'}
          aria-activedescendant={open && results.length ? id + '-' + index : undefined}
          placeholder="城市或代碼"
          value={query ?? getCityNameZh(code) + ' ' + code}
          onFocus={() => search('')}
          onBlur={() => setQuery(null)}
          onChange={(e) => search(e.target.value)}
          onKeyDown={handleKeys}
        />
      </label>
      {open && (
        <ul id={id + '-options'} className="popover airports" role="listbox" aria-label={label}>
          {!results.length && (
            <li>
              {status === 'loading'
                ? '搜尋中…'
                : status === 'error'
                  ? '無法載入機場，請稍後重試'
                  : '找不到機場，請改用城市名或機場代碼'}
            </li>
          )}
          {results.map((a, i) => (
            <li
              key={a.code}
              role="option"
              id={id + '-' + i}
              aria-selected={i === index}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => setIndex(i)}
              onClick={() => select(a)}
            >
              <div>
                {a.cityZh} · {a.countryZh}
                <small>{a.nameZh}</small>
              </div>
              <b>{a.code}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
