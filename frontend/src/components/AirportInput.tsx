import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { MapPin, Search } from 'lucide-react';
import { fetchAirports } from '../api/client';
import type { Airport } from '../types/flight';

interface AirportInputProps {
  id: string;
  label: string;
  code: string;
  displayLabel: string;
  onSelect: (airport: Airport) => void;
  placeholder?: string;
}

export function AirportInput({
  id,
  label,
  code,
  displayLabel,
  onSelect,
  placeholder,
}: AirportInputProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(displayLabel);
  const [results, setResults] = useState<Airport[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isEditingRef = useRef(false);

  useEffect(() => {
    if (!isEditingRef.current) {
      setQuery(displayLabel);
    }
  }, [displayLabel]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        isEditingRef.current = false;
        setQuery(displayLabel);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [displayLabel]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const searchTerm = isEditingRef.current ? query : '';
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const list = await fetchAirports(searchTerm);
        if (!cancelled) {
          setResults(list);
          setActiveIndex(0);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const handleSelect = (airport: Airport) => {
    isEditingRef.current = false;
    setQuery(`${airport.cityZh} (${airport.code})`);
    setOpen(false);
    onSelect(airport);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open && (event.key === 'ArrowDown' || event.key === 'Enter')) {
      setOpen(true);
      return;
    }

    if (event.key === 'Escape') {
      setOpen(false);
      isEditingRef.current = false;
      setQuery(displayLabel);
      return;
    }

    if (!results.length) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      handleSelect(results[activeIndex]);
    }
  };

  return (
    <div className="airport-field" ref={containerRef}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className={`airport-input-box ${open ? 'is-open' : ''}`}>
        <span className="iata-pill">{code}</span>
        <input
          id={id}
          type="text"
          className="airport-text-input"
          value={query}
          placeholder={placeholder ?? '輸入城市或代碼'}
          autoComplete="off"
          onFocus={() => {
            setOpen(true);
            isEditingRef.current = false;
          }}
          onChange={(e) => {
            isEditingRef.current = true;
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
        <Search size={15} className="airport-input-icon" aria-hidden="true" />
      </div>

      {open && (
        <ul className="airport-dropdown" role="listbox" aria-label={`${label}機場清單`}>
          {loading ? (
            <li className="airport-dropdown-empty">搜尋機場中...</li>
          ) : results.length === 0 ? (
            <li className="airport-dropdown-empty">找不到符合的機場，可輸入如 TPE、NRT、東京</li>
          ) : (
            results.map((airport, idx) => (
              <li
                key={airport.code}
                role="option"
                aria-selected={idx === activeIndex}
                className={`airport-option ${idx === activeIndex ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(airport);
                }}
              >
                <MapPin size={14} className="airport-option-pin" aria-hidden="true" />
                <div className="airport-option-text">
                  <span className="airport-option-city">
                    {airport.cityZh} · {airport.countryZh}
                  </span>
                  <span className="airport-option-name">
                    {airport.nameZh} ({airport.cityEn})
                  </span>
                </div>
                <span className="airport-option-code">{airport.code}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
