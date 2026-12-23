import { useState } from 'react';
import { Map as MapIcon } from 'lucide-react';
import { shortcuts } from '../data/areas';
import { placeParts, regions } from '../data/regions';
import { visaFree, visaSource } from '../data/visaFree';
import { findArea, placeCodes } from '../utils/places';

interface Props {
  /** An airport code or the id of an area. */
  code: string;
  areas?: boolean;
  fallback: string;
  onSelect: (code: string) => void;
  onOpenMap: () => void;
}

const visaTab = '免簽國';

/** Well-known places by region, shown until the user types. */
export function AirportBrowser({ code, areas, fallback, onSelect, onOpenMap }: Props) {
  const [name, setName] = useState(() => {
    if (areas && visaFree.some((v) => v.id === code)) return visaTab;
    const region =
      regions.find((r) => shortcuts[r.name].includes(code)) ??
      regions.find((r) => r.codes.includes(placeCodes(code)[0]));
    return region?.name ?? fallback;
  });
  const region = regions.find((r) => r.name === name);
  return (
    <>
      <div className="region-bar">
        <div className="region-tabs" role="group" aria-label="地區">
          {[...regions.map((r) => r.name), ...(areas ? [visaTab] : [])].map((tab) => (
            <button type="button" key={tab} aria-pressed={tab === name} onClick={() => setName(tab)}>
              {tab}
            </button>
          ))}
        </div>
        <button type="button" className="map-button" onClick={onOpenMap}>
          <MapIcon size={16} aria-hidden="true" />
          點地圖
        </button>
      </div>
      {region ? (
        <RegionPlaces region={region} code={code} areas={areas} onSelect={onSelect} />
      ) : (
        <VisaFreePlaces code={code} onSelect={onSelect} />
      )}
    </>
  );
}

function RegionPlaces({
  region: { name, codes, main, others },
  code,
  areas,
  onSelect,
}: Pick<Props, 'code' | 'areas' | 'onSelect'> & { region: (typeof regions)[number] }) {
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
      {areas && (
        <div className="area-places" role="group" aria-label={name + '整區搜尋'}>
          <span>整區搜尋</span>
          {shortcuts[name].map((id) => (
            <button type="button" key={id} aria-pressed={id === code} onClick={() => onSelect(id)}>
              {findArea(id)!.name}
            </button>
          ))}
        </div>
      )}
      <div className="main-places" role="group" aria-label={name + '主要機場'}>
        {main.map((c) => place(c, true))}
      </div>
      <div className="region-places" role="group" aria-label={name + '其他機場'}>
        {others.map((c) => place(c, false))}
      </div>
    </>
  );
}

function VisaFreePlaces({ code, onSelect }: Pick<Props, 'code' | 'onSelect'>) {
  return (
    <>
      {visaFree.map(({ id, name, countries }) => (
        <section key={id} className="visa-places" aria-label={name + '免簽國'}>
          <h3>{name}</h3>
          <div className="area-places">
            <button
              type="button"
              className="whole"
              aria-pressed={id === code}
              onClick={() => onSelect(id)}
            >
              {name}全部
            </button>
            {countries.map(({ name: country, place, stay, applies }) => (
              <button
                type="button"
                key={country}
                aria-pressed={place === code}
                onClick={() => onSelect(place)}
              >
                {country}
                {stay && (
                  <small>
                    {stay}
                    {applies && <i title="須先上網申請旅行許可">＊</i>}
                  </small>
                )}
              </button>
            ))}
          </div>
          {name === '歐洲' && <p>沒有標示天數的是申根區，每 180 天合計最多停留 90 天。</p>}
        </section>
      ))}
      <p className="visa-note">
        適用中華民國護照。＊須先上網申請旅行許可。資料取自
        <a href={visaSource.url} target="_blank" rel="noreferrer">
          外交部領事事務局
        </a>
        （{visaSource.updated} 更新），出發前請再確認入境規定。
      </p>
    </>
  );
}
