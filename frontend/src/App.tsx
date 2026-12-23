import { FilterMenu } from './components/FilterMenu';
import { usePopup } from './components/usePopup';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Globe2,
  Heart,
  History,
  Plane,
  Settings2,
  X,
} from 'lucide-react';
import { fetchProviderStatus } from './api/client';
import { SearchForm, tripNames, type SearchFormValues } from './components/SearchForm';
import { cabins } from './utils/cabin';
import { restoreSearch } from './utils/journey';
import { QuotaMeter } from './components/QuotaMeter';
import { Results } from './components/Results';
import type { ProviderId } from './types/flight';
import { addDaysToDate, addDaysToIso, getCityNameZh } from './utils/format';
import { placeName } from './utils/places';

const destinations = [
  { code: 'NRT', image: 'tokyo', country: '日本', duration: '3 小時 15 分' },
  { code: 'ICN', image: 'seoul', country: '韓國', duration: '2 小時 35 分' },
  { code: 'KIX', image: 'osaka', country: '日本', duration: '2 小時 45 分' },
  { code: 'BKK', image: 'bangkok', country: '泰國', duration: '3 小時 50 分' },
  { code: 'SIN', image: 'singapore', country: '新加坡', duration: '4 小時 40 分' },
];

const routes = [
  { name: '日本雙城', stops: ['TPE', 'NRT', 'KIX', 'TPE'], days: [0, 3, 7] },
  { name: '韓國雙城', stops: ['TPE', 'ICN', 'PUS', 'TPE'], days: [0, 3, 6] },
  { name: '東京轉機到札幌', stops: ['TPE', 'NRT', 'CTS'], days: [0, 0] },
];

function plan(route: (typeof routes)[number], start: string) {
  return route.days.map((days, i) => ({
    origin: route.stops[i],
    destination: route.stops[i + 1],
    date: addDaysToDate(start, days),
  }));
}

const start = addDaysToIso(14);
const initial: SearchFormValues = {
  origin: 'TPE',
  destination: 'NRT',
  outboundDate: start,
  returnDate: addDaysToDate(start, 5),
  tripType: 'round_trip',
  multiLegs: plan(routes[0], start),
  adults: 1,
  cabinClass: 'economy',
  currency: 'TWD',
  direct: false,
};

function useLocalList<T>(key: string) {
  const [items, setItems] = useState<T[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(saved)) return saved;
    } catch {
      /* Storage may be unavailable in private browsing. */
    }
    return [];
  });
  const save = (next: T[]) => {
    setItems(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Keep in memory. */
    }
  };
  return [items, save] as const;
}

const menus = { history: '搜尋紀錄', favorites: '我的收藏', settings: '搜尋設定' };

export function App() {
  const [choice, setProvider] = useState<ProviderId | null>(null);
  const [defaultProvider, setDefaultProvider] = useState<ProviderId>('mock');
  const [live, setLive] = useState(false);
  const [providerState, setProviderState] = useState<'checking' | 'ready' | 'failed'>('checking');
  const [statusVersion, setStatusVersion] = useState(0);
  const provider = live ? (choice ?? defaultProvider) : 'mock';
  const refreshStatus = () => setStatusVersion((v) => v + 1);
  const [values, setValues] = useState<SearchFormValues>(() => {
    try {
      return restoreSearch(localStorage.getItem('singaway.form.v1'), initial, addDaysToIso(0));
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('singaway.form.v1', JSON.stringify(values));
    } catch {
      /* The current session still works without storage. */
    }
  }, [values]);
  const [search, setSearch] = useState<{ values: SearchFormValues; provider: ProviderId } | null>(
    null,
  );
  const [history, saveHistory] = useLocalList<SearchFormValues>('singaway.searches.v1');
  const [favorites, saveFavorites] = useLocalList<string>('singaway.destinations.v1');
  const [menu, setMenu] = useState<keyof typeof menus | null>(null);
  const [first, setFirst] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    setProviderState('checking');
    async function check(attempt: number) {
      try {
        const status = await fetchProviderStatus(controller.signal);
        if (controller.signal.aborted) return;
        setDefaultProvider(status.defaultProvider);
        setLive(status.providers.serpapi.configured);
        setProviderState('ready');
      } catch {
        if (controller.signal.aborted) return;
        if (attempt < 2) timer = window.setTimeout(() => check(attempt + 1), 600 * (attempt + 1));
        else setProviderState('failed');
      }
    }
    check(0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [statusVersion]);

  const tools = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  function closeTools() {
    setMenu(null);
    opener.current?.focus({ preventScroll: true });
  }
  usePopup(!!menu, opener, tools, () => setMenu(null), 'end');
  useLayoutEffect(() => {
    // The shared panel follows all utility buttons in DOM order.
    if (menu) tools.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [menu]);

  function openForm(next: SearchFormValues) {
    setValues(next);
    setSearch(null);
    setMenu(null);
    window.scrollTo(0, 0);
  }

  function submit(next: SearchFormValues, source = provider) {
    setValues(next);
    setProvider(source);
    setMenu(null);
    setSearch({ values: next, provider: source });
    saveHistory(
      [next, ...history.filter((item) => JSON.stringify(item) !== JSON.stringify(next))].slice(
        0,
        8,
      ),
    );
    window.scrollTo(0, 0);
  }

  function quickSearch(code: string) {
    const next = { ...values, origin: 'TPE', destination: code, tripType: 'round_trip' as const };
    if (next.outboundDate < addDaysToIso(0)) openForm(next);
    else submit(next);
  }

  function toggleFavorite(code: string) {
    saveFavorites(
      favorites.includes(code) ? favorites.filter((c) => c !== code) : [...favorites, code],
    );
  }

  return (
    <>
      <header className="masthead">
        <div className="wrap">
          <button
            className="brand"
            onClick={() => openForm(values)}
            aria-label="高歌離席 SingAway 首頁"
          >
            <img src="/mark.svg" width="44" height="44" alt="" />
            高歌離席 <em>SingAway</em>
          </button>
          <nav className="utilities" aria-label="個人工具">
            {(
              [
                ['history', History],
                ['favorites', Heart],
                ['settings', Globe2],
              ] as const
            ).map(([name, Icon]) => (
              <button
                key={name}
                aria-expanded={menu === name}
                aria-controls={menu === name ? 'personal-tools' : undefined}
                aria-label={menus[name]}
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  if (name === 'settings' && menu !== name) refreshStatus();
                  setMenu(menu === name ? null : name);
                }}
              >
                <Icon size={19} />
                {name === 'settings' ? (
                  <>
                    {values.currency}
                    <ChevronDown className="choice-arrow" size={16} aria-hidden="true" />
                  </>
                ) : (
                  <span>{menus[name]}</span>
                )}
              </button>
            ))}
            <QuotaMeter />
            {menu && (
              <section id="personal-tools" ref={tools} popover="manual" className="popover tools" aria-label={menus[menu]}>
                <header>
                  <h2>{menus[menu]}</h2>
                  <button
                    className="icon"
                    aria-label="關閉"
                    onClick={closeTools}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab' && e.shiftKey) {
                        e.preventDefault();
                        closeTools();
                      }
                    }}
                  >
                    <X size={18} />
                  </button>
                </header>
                {menu === 'settings' && (
                  <>
                    <div className="setting">
                      <Globe2 size={16} /> 顯示幣別
                      <FilterMenu
                        label="顯示幣別" chosen={values.currency}
                        describedBy={search ? 'currency-notice' : undefined}
                        choices={['TWD', 'USD', 'JPY', 'HKD', 'SGD', 'EUR'].map((value) => ({ value, text: value }))}
                        onChoose={(currency) => {
                          const next = { ...values, currency };
                          closeTools();
                          if (search) submit(next, search.provider);
                          else openForm(next);
                        }}
                      />
                    </div>
                    {search && (
                      <p id="currency-notice">
                        換幣會重新查價並重設票價區間。其他篩選會保留，查到原班次時會自動選回。
                      </p>
                    )}
                    <div className="setting">
                      <Settings2 size={16} /> 票價來源
                      <FilterMenu<ProviderId>
                        label="票價來源" chosen={provider}
                        choices={[
                          { value: 'serpapi', text: '即時票價', disabled: !live },
                          { value: 'mock', text: '模擬票價' },
                        ]}
                        onChoose={(value) => {
                          setProvider(value);
                          closeTools();
                          openForm(values);
                        }}
                      />
                    </div>
                    <p role="status">
                      {providerState === 'failed'
                        ? '無法確認票價來源，請檢查後端連線。'
                        : providerState === 'checking' && !live
                          ? '正在確認即時票價是否可用…'
                          : !live
                            ? '後端尚未設定 SerpApi 金鑰，目前僅提供模擬票價。'
                            : search
                              ? '切換票價來源會回到搜尋首頁。'
                              : '設定會套用到下一次搜尋。'}
                    </p>
                    {(providerState === 'failed' || (!live && providerState === 'ready')) && (
                      <button className="text-action" type="button" onClick={refreshStatus}>
                        重新檢查
                      </button>
                    )}
                  </>
                )}
                {menu === 'favorites' && (
                  <>
                    {!favorites.length && <p>點選目的地照片上的愛心，就能在這裡快速搜尋。</p>}
                    {destinations
                      .filter((d) => favorites.includes(d.code))
                      .map((d) => (
                        <div className="saved" key={d.code}>
                          <button onClick={() => quickSearch(d.code)}>
                            <img src={'/images/' + d.image + '.jpg'} alt="" />
                            {getCityNameZh(d.code)} · {d.code}
                          </button>
                          <button
                            className="icon"
                            aria-label="取消收藏"
                            onClick={() => toggleFavorite(d.code)}
                          >
                            <Heart size={19} fill="currentColor" />
                          </button>
                        </div>
                      ))}
                  </>
                )}
                {menu === 'history' && (
                  <>
                    {!history.length && <p>搜尋過的航線會保留在這台裝置上。</p>}
                    {history.map((item, i) => {
                      const multi = item.tripType === 'multi_city';
                      return (
                        <button className="history" key={i} onClick={() => openForm(item)}>
                          <strong>
                            {multi
                              ? item.multiLegs
                                  .map((l) => l.origin + '–' + l.destination)
                                  .join(' · ')
                              : placeName(item.origin) +
                                ' → ' +
                                placeName(item.destination)}
                          </strong>
                          <small>
                            {tripNames[item.tripType]} ·{' '}
                            {multi ? item.multiLegs[0].date.replaceAll('-', '/') : item.outboundDate.replaceAll('-', '/')}
                            {item.tripType === 'round_trip' && ' – ' + item.returnDate.replaceAll('-', '/')} ·{' '}
                            {item.adults} 人 · {cabins[item.cabinClass]}
                            {item.returnCabinClass && '／' + cabins[item.returnCabinClass]}
                          </small>
                        </button>
                      );
                    })}
                    {history.length > 0 && (
                      <button className="text-action" onClick={() => saveHistory([])}>
                        清除搜尋紀錄
                      </button>
                    )}
                  </>
                )}
              </section>
            )}
          </nav>
        </div>
      </header>
      {search ? (
        <Results
          key={search.provider}
          onUpdate={(next) => submit(next, search.provider)}
          initial={search.values}
          provider={search.provider}
          onEdit={() => openForm(values)}
          onMock={() => submit(values, 'mock')}
        />
      ) : (
        <main>
          <section className="hero">
            <div className="wrap intro">
              <h1>
                下一站，
                <span>
                  想去哪裡
                  <svg viewBox="0 0 220 16" aria-hidden="true">
                    <path d="M3 13Q94 -5 216 7Q223 9 214 11Q110 6 7 16Z" />
                  </svg>
                </span>
                ？
              </h1>
              <p>搜尋航班、比較票價，輕鬆規劃每一段旅程。</p>
            </div>
          </section>
          <div className="wrap home">
            <SearchForm
              values={values}
              onChange={(patch) => setValues({ ...values, ...patch })}
              onSubmit={() => submit(values)}
            />
            <section className="explore">
              <header>
                <h2>熱門目的地</h2>
                <span>台北出發 · 來回</span>
                <div>
                  <button
                    className="icon"
                    aria-label="上一個目的地"
                    onClick={() =>
                      setFirst((first + destinations.length - 1) % destinations.length)
                    }
                  >
                    <ChevronLeft size={19} />
                  </button>
                  <button
                    className="icon"
                    aria-label="下一個目的地"
                    onClick={() => setFirst((first + 1) % destinations.length)}
                  >
                    <ChevronRight size={19} />
                  </button>
                </div>
              </header>
              <div className="destinations">
                {[...destinations.slice(first), ...destinations.slice(0, first)]
                  .slice(0, 4)
                  .map((d) => {
                    const saved = favorites.includes(d.code);
                    const name = getCityNameZh(d.code);
                    return (
                      <article className="place" key={d.code}>
                        <button
                          className="place-link"
                          aria-label={'搜尋台北往返' + name + '的航班'}
                          onClick={() => quickSearch(d.code)}
                        >
                          <div className="photo">
                            <img src={'/images/' + d.image + '.jpg'} alt="" className={d.image} />
                          </div>
                          <div className="place-title">
                            <strong>{name}</strong>
                            <span>
                              {d.country} · {d.code}
                            </span>
                            <ArrowRight size={18} />
                          </div>
                          <small>
                            <Clock3 size={14} />
                            直飛約 {d.duration}
                          </small>
                        </button>
                        <button
                          className="icon save"
                          aria-label={(saved ? '取消收藏' : '收藏') + name}
                          aria-pressed={saved}
                          onClick={() => toggleFavorite(d.code)}
                        >
                          <Heart size={19} fill={saved ? 'currentColor' : 'none'} />
                        </button>
                      </article>
                    );
                  })}
              </div>
            </section>
            <section className="ideas">
              <h2>多航段靈感</h2>
              {routes.map((route) => (
                <button
                  key={route.name}
                  onClick={() =>
                    openForm({
                      ...values,
                      tripType: 'multi_city',
                      returnCabinClass: undefined,
                      multiLegs: plan(route, values.outboundDate),
                    })
                  }
                >
                  <Plane size={19} />
                  <strong>{route.name}</strong>
                  <span>{route.stops.map(getCityNameZh).join(' → ')}</span>
                  <ArrowRight size={18} />
                </button>
              ))}
            </section>
          </div>
        </main>
      )}
    </>
  );
}
