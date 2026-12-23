import { useState } from 'react';
import { Globe } from 'lucide-react';
import { placeParts, regions } from '../data/regions';

interface Props {
  code: string;
  fallback: string;
  onSelect: (code: string) => void;
  onOpenMap: () => void;
}

/** Well-known places by region, shown until the user types. */
export function AirportBrowser({ code, fallback, onSelect, onOpenMap }: Props) {
  const [name, setName] = useState(
    regions.find((r) => r.codes.includes(code))?.name ?? fallback,
  );
  const { codes, main, others } = regions.find((r) => r.name === name)!;
  const place = (c: string, isMain: boolean) => {
    const { city, airport } = placeParts(c, codes);
    return (
      <button
        type="button"
        key={c}
        aria-pressed={c === code}
        aria-label={city + airport + ' ' + c}
        onClick={() => onSelect(c)}
      >
        {isMain ? (
          <>
            <strong>{city}</strong>
            <small>
              {airport && airport + ' '}
              <b>{c}</b>
            </small>
          </>
        ) : (
          city + (airport && `（${airport}）`)
        )}
      </button>
    );
  };
  return (
    <>
      <div className="region-bar">
        <div className="region-tabs" role="group" aria-label="地區">
          {regions.map((r) => (
            <button
              type="button"
              key={r.name}
              aria-pressed={r.name === name}
              onClick={() => setName(r.name)}
            >
              {r.name}
            </button>
          ))}
        </div>
        <button type="button" className="map-button" onClick={onOpenMap}>
          <Globe size={16} aria-hidden="true" />
          世界地圖
        </button>
      </div>
      <div className="main-places" role="group" aria-label={name + '主要機場'}>
        {main.map((c) => place(c, true))}
      </div>
      <div className="region-places" role="group" aria-label={name + '其他機場'}>
        {others.map((c) => place(c, false))}
      </div>
    </>
  );
}
