import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Building2, MapPinned, Plane, PlaneLanding, PlaneTakeoff } from 'lucide-react';
import { fetchAirports } from '../api/client';
import type { Airport } from '../types/flight';
import { groupByCity, matchedPart } from '../utils/airports';
import { areaDetail, findArea, placeName, searchAreas } from '../utils/places';
import { AirportBrowser } from './AirportBrowser';

interface Props {
  id: string;
  /** An airport code or the id of an area. */
  code: string;
  /** Offer whole countries and regions too. */
  areas?: boolean;
  destination?: boolean;
  onSelect: (code: string) => void;
  onOpenMap: () => void;
}

function Match({ text, query }: { text: string; query: string }) {
  const part = matchedPart(text, query);
  if (!part) return text;
  const [from, to] = part;
  return (
    <>
      {text.slice(0, from)}
      <mark>{text.slice(from, to)}</mark>
      {text.slice(to)}
    </>
  );
}

export function AirportInput({ id, code, areas, destination, onSelect, onOpenMap }: Props) {
  const [query, setQuery] = useState<string | null>(null);
  const [results, setResults] = useState<Airport[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [index, setIndex] = useState(0);
  const [shift, setShift] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const open = query !== null;
  const term = query?.trim() ?? '';
  const label = destination ? '目的地' : '出發地';
  const area = findArea(code);
  const value = area ? area.name : placeName(code) + ' ' + code;
  // Three letters may be an airport code, which then comes first. Wait for the answer to tell.
  const isCode = /^[a-z]{3}$/i.test(term);
  const found = areas && term && !(isCode && status === 'loading') ? searchAreas(term) : [];
  const codeFirst = isCode && results[0]?.code === term.toUpperCase();
  const options = codeFirst
    ? [...results.map((a) => a.code), ...found.map((a) => a.id)]
    : [...found.map((a) => a.id), ...results.map((a) => a.code)];
  const areaStart = codeFirst ? results.length : 0;
  const airportStart = codeFirst ? 0 : found.length;
  const Icon = destination ? PlaneLanding : PlaneTakeoff;

  useEffect(() => {
    if (!term) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const airports = await fetchAirports(term);
        if (cancelled) return;
        setResults(airports);
        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('error');
      }
    }, 140);
    return () => {
      clearTimeout(timer);
      cancelled = true;
    };
  }, [term]);

  // The panel is wider than the field, so slide it back when it would leave the screen.
  useLayoutEffect(() => {
    if (!open) return;
    const { left } = container.current!.getBoundingClientRect();
    const room = document.documentElement.clientWidth - panel.current!.offsetWidth - 16;
    setShift(Math.max(16, Math.min(left, room)) - left);
    panel.current!.scrollIntoView({ block: 'nearest' });
  }, [open]);

  const search = (text: string) => {
    if (text === query) return;
    setQuery(text);
    setResults([]);
    setStatus('loading');
    setIndex(0);
  };
  const close = () => {
    setQuery(null);
    input.current?.blur();
  };
  const select = (next: string) => {
    onSelect(next);
    close();
  };
  const handleKeys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (options[index]) select(options[index]);
    }
    if (options.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      setIndex(next);
      document.getElementById(id + '-' + next)?.scrollIntoView({ block: 'nearest' });
    }
  };

  return (
    <div
      ref={container}
      className={destination ? 'airport destination' : 'airport'}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setQuery(null);
      }}
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') close();
      }}
    >
      <label className={open ? 'field open' : 'field'}>
        <span className="field-label">
          <Icon size={17} />
          {label}
        </span>
        {!open && (
          <span className="field-value">
            <span className="city">{placeName(code)}</span>{' '}
            <small>{area ? area.codes.length + ' 座機場' : code}</small>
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
          aria-activedescendant={term && options.length ? id + '-' + index : undefined}
          placeholder={areas ? '國家、城市或機場' : '城市、機場或代碼'}
          value={query ?? value}
          onFocus={() => {
            if (!open) search('');
          }}
          onChange={(e) => search(e.target.value)}
          onKeyDown={handleKeys}
        />
      </label>
      {open && (
        <div
          ref={panel}
          id={id + '-options'}
          className="popover airport-panel"
          tabIndex={-1}
          style={{ left: shift }}
          // Keep typing possible after a click on a tab or a result.
          onMouseDown={(e) => {
            if (e.target !== e.currentTarget) e.preventDefault();
          }}
        >
          {!term ? (
            <AirportBrowser
              code={code}
              areas={areas}
              fallback={destination ? '日韓' : '台灣'}
              onSelect={select}
              onOpenMap={() => {
                close();
                onOpenMap();
              }}
            />
          ) : !options.length ? (
            <p className="airport-status" role="status">
              {status === 'loading'
                ? '搜尋中…'
                : status === 'error'
                  ? '無法載入機場，請稍後重試'
                  : '找不到機場，請改用中英文城市名、機場名或代碼'}
            </p>
          ) : (
            <div role="listbox" aria-label={label} className="place-options">
              {found.length > 0 && (
                <div role="group" aria-label="整區搜尋" className={codeFirst ? 'last' : undefined}>
                  {found.map((a, i) => (
                    <div
                      key={a.id}
                      className="airport-row area-row"
                      role="option"
                      id={id + '-' + (areaStart + i)}
                      aria-selected={areaStart + i === index}
                      onMouseMove={() => setIndex(areaStart + i)}
                      onClick={() => select(a.id)}
                    >
                      <MapPinned size={17} aria-hidden="true" />
                      <span>
                        <strong>
                          <Match text={a.name} query={term} />
                        </strong>
                        <small>{areaDetail(a)}</small>
                      </span>
                      <em>{a.kind}</em>
                    </div>
                  ))}
                </div>
              )}
              {groupByCity(results).map((city) => (
                <div role="group" key={city.key} aria-label={city.cityZh + '，' + city.countryZh}>
                  <div className="city-row" aria-hidden="true">
                    <Building2 size={17} />
                    <span>
                      <Match text={city.cityZh} query={term} />，{city.countryZh}
                    </span>
                  </div>
                  {city.airports.map(({ airport: a, index: position }) => {
                    const i = airportStart + position;
                    return (
                    <div
                      key={a.code}
                      className="airport-row"
                      role="option"
                      id={id + '-' + i}
                      aria-selected={i === index}
                      onMouseMove={() => setIndex(i)}
                      onClick={() => select(a.code)}
                    >
                      <Plane size={16} aria-hidden="true" />
                      <span>
                        <Match text={a.nameZh} query={term} />
                        {/[a-z]/i.test(term) && a.nameEn !== a.nameZh && (
                          <small lang="en">
                            <Match text={a.nameEn} query={term} />
                          </small>
                        )}
                      </span>
                      <small>
                        <Match text={a.icao} query={term} />
                      </small>
                      <b>
                        <Match text={a.code} query={term} />
                      </b>
                    </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
