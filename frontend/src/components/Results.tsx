import '../results.css';
import { LegEditor } from './LegEditor';
import { switchTrip, slotChange, presets } from '../utils/journey';
import type { TripType } from '../types/flight';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Plus,
  Pencil,
  Route,
  Clock3,
  TicketsPlane,
  ArrowRight,
  CalendarDays,
  Check,
  LoaderCircle,
  Plane,
} from 'lucide-react';
import type { CabinClass, FlightOffer, ProviderId } from '../types/flight';
import {
  asOneTicket,
  changeCabin,
  flownRoute,
  hasOpenJaw,
  isWide,
  mixedCabins,
  planSearch,
  ticketTotal,
} from '../utils/flightPlan';
import { useFlightStars } from './useFlightStars';
import { useFlightBoard } from './useFlightBoard';
import { formatDateShortWithWeekday } from '../utils/format';
import { placeName, shortAirport } from '../utils/places';
import { AreaStatus } from './AreaResults';
import { tripNames, type SearchFormValues } from './SearchForm';
import { cabins } from '../utils/cabin';
import { FlightOperations } from './FlightOperations';
import { BookingQuotes } from './BookingQuotes';
import { compareAirports } from '../utils/airportComparison';
import { allAirports, FilterBar, type FilterSettings } from './FilterBar';
import { CabinMenu, PassengerMenu } from './TravelMenus';
import { FilterMenu } from './FilterMenu';
import { carrierLimits, type CarrierLimit } from '../utils/carriers';
import { ItineraryTimeline } from './ItineraryTimeline';
import { ItineraryComparePanel } from './ItineraryComparePanel';

interface Props {
  initial: SearchFormValues;
  provider: ProviderId;
  onEdit: () => void;
  onUpdate: (next: SearchFormValues) => void;
  onMock: () => void;
}

function LegPlace({ code }: { code: string }) {
  const name = placeName(code);
  if (!/^[A-Z]{3}$/.test(code) || name === code) return <span>{name}</span>;
  return <span>{shortAirport(code)}<small className="leg-code">{code}</small></span>;
}

export function Results({ initial, provider, onEdit, onMock, onUpdate }: Props) {
  const { tripType, adults, cabinClass } = initial;
  const { legs, requests: planned, split, openJaw } = useMemo(
    () => planSearch(initial, provider),
    [initial, provider],
  );
  const {
    columns: results, requests, selected, select, refresh, lookCloser,
    routeKeys,
  } = useFlightBoard(
    planned,
    split,
    openJaw,
  );
  const [settings, setSettings] = useState<Record<number, FilterSettings & {
    key: string;
    route: string;
  }>>({});
  const filters = results.map(({ key }, i) => {
    const saved = settings[i];
    const route = routeKeys[i];
    const defaults: FilterSettings = {
      stops: initial.direct ? 'direct' : 'all', sort: 'price', airline: '',
      carriers: initial.carriers ?? 'any',
      ends: allAirports, limit: { min: null, max: null },
    };
    return {
      ...defaults, ...saved, key, route,
      airline: saved && (saved.route === route || results[i].data?.offers.some(
        (offer) => offer.airlines.includes(saved.airline),
      )) ? saved.airline : '',
      // A price range is denominated in the currency of this exact quote.
      limit: saved?.key === key ? saved.limit : defaults.limit,
      ends: saved?.route === route ? saved.ends : defaults.ends,
      slot: initial.slots?.[i] ?? 'all',
    };
  });
  const carriers = filters.every((f) => f.carriers === filters[0].carriers)
    ? filters[0].carriers : undefined;
  const wide = isWide(planned[0]);
  const wideEnds = planned.map(({ origin, destination }) => ({
    origin: !!origin?.includes(','),
    destination: !!destination?.includes(','),
  }));
  // Flights chosen one way at a time are booked as one trip whenever they share a cabin.
  const trip = split ? asOneTicket(initial, selected) : undefined;
  const together = trip && planSearch(trip, provider).requests;
  const listed = useMemo(
    () => (provider === 'serpapi' ? results.flatMap((r) => r.data?.offers ?? []) : []),
    [provider, ...results.map((r) => r.data)],
  );
  const stars = useFlightStars();
  const starError =
    stars.error || (results.some((r) => r.data?.meta.starError) && '暫時無法讀取星號航班');
  const board = useRef<HTMLDivElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [ticket, setTicket] = useState(0);
  const [move, setMove] = useState(false);
  const index = selected.findIndex((o) => !o);
  const complete = index < 0;
  const chosen = selected.filter((o): o is FlightOffer => !!o);
  const fareIndex = split ? ticket : legs.length - 1;
  const current = selected[fareIndex];

  function showLeg(i: number) {
    const panel = board.current?.children[i] as HTMLElement | undefined;
    if (!panel) return;
    panel.scrollIntoView({ block: 'nearest', inline: 'start' });
    panel.focus({ preventScroll: true });
  }

  function choose(i: number, offer: FlightOffer) {
    select(i, offer);
    if (split) {
      const other = i === 0 ? 1 : 0;
      if (!selected[other]) showLeg(other);
      else setMove(true);
    } else if (i + 1 < legs.length) showLeg(i + 1);
    else setMove(true);
  }

  function showSidebar() {
    sidebar.current?.scrollIntoView({ block: 'nearest', inline: 'end' });
    sidebar.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!move) return;
    showSidebar();
    // On short screens show the price comparison without hiding it below the timeline.
    const panel = sidebar.current;
    const comparison = panel?.querySelector<HTMLElement>('.compare');
    comparison?.focus({ preventScroll: true });
    if (panel && comparison && panel.scrollHeight > panel.clientHeight) {
      panel.scrollTop += comparison.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    }
    setMove(false);
  }, [move]);

  const lost = results.findIndex((r) => r.lost);
  useLayoutEffect(() => {
    if (lost >= 0) showLeg(lost);
  }, [lost]);

  function comparisonSide(i: number) {
    return {
      request: requests[i], filter: filters[i], selected: selected[i]!,
      offers: results[i].data?.offers,
    };
  }

  const columns = legs.map((item, i) => ({
    ...item,
    // The way back from an area starts at the airport of the chosen flight.
    ...(wide && !openJaw && i && selected[0]
      ? { origin: flownRoute(selected[0]).destination, destination: flownRoute(selected[0]).origin }
      : {}),
    label:
      tripType === 'round_trip'
        ? i
          ? '回程'
          : '去程'
        : tripType === 'one_way'
          ? '單程'
          : '第 ' + (i + 1) + ' 段',
    selectedOffer: selected[i],
  }));

  return (
    <main className="results wrap">
      <div className="board-toolbar">
        <header className="results-top">
          <button className="text-action" onClick={onEdit}>
            <ArrowLeft size={17} />
            修改搜尋
          </button>
          <FilterMenu<TripType>
            label="行程類型" icon={Route} chosen={tripType}
            choices={(Object.keys(tripNames) as TripType[]).map((value) => ({ value, text: tripNames[value] }))}
            onChoose={(type) => onUpdate(switchTrip(initial, type))}
          />
          {tripType === 'multi_city' && legs.length < 4 && (
            <button className="text-action" onClick={() => setEditing(legs.length)}>
              <Plus size={15} />
              新增航段
            </button>
          )}
          <PassengerMenu value={adults} onChange={(adults) => onUpdate({ ...initial, adults })} />
          <CabinMenu
            label="全程艙等" value={cabinClass}
            mixed={mixedCabins(initial) ? '混合艙等' : undefined}
            onChange={(value) => onUpdate(changeCabin(initial, value))}
          />
          {tripType === 'round_trip' && (
            <FilterMenu
              label="快速時段" icon={Clock3}
              chosen={Object.keys(presets).find((name) =>
                presets[name].every((v, i) => initial.slots?.[i] === v),
              ) ?? ''}
              choices={[
                { value: '', text: '快速時段' },
                ...Object.keys(presets).map((name) => ({ value: name, text: name })),
                { value: 'reset', text: '清除時段' },
              ]}
              onChoose={(value) => onUpdate({ ...initial, slots: presets[value] ?? [] })}
            />
          )}
          {hasOpenJaw(initial) && (
            <FilterMenu
              label="回程機場" icon={ArrowLeftRight} chosen={initial.sameAirport ? 'same' : 'any'}
              choices={[
                { value: 'any', text: '可不同機場進出' },
                { value: 'same', text: '同機場來回' },
              ]}
              onChoose={(value) => onUpdate({ ...initial, sameAirport: value === 'same' })}
            />
          )}
          <FilterMenu<CarrierLimit>
            label="廉價航空" icon={TicketsPlane} chosen={carriers}
            text={carriers ? undefined : '廉航依航段'}
            choices={(Object.keys(carrierLimits) as CarrierLimit[]).map((value) => ({ value, text: carrierLimits[value] }))}
            onChoose={(value) => {
              setSettings(Object.fromEntries(
                filters.map((f, i) => [i, { ...f, airline: '', carriers: value }]),
              ));
              onUpdate({ ...initial, carriers: value });
            }}
          />
          {starError && (
            <div className="error star-error" role="alert">
              {starError}
            </div>
          )}
          {provider === 'mock' && <small>模擬資料</small>}
        </header>
        <div className="board-info">
          <h1>{complete ? '核對行程' : '選擇' + columns[index].label + '航班'}</h1>
          <span role="status">
            已選 {chosen.length} / {legs.length} 段
          </span>
          {!split && chosen.length > 1 && <small>更換前段航班時，後續航段需重選</small>}
          <button className="text-action open-summary" onClick={showSidebar}>
            旅程與票價 <ArrowRight size={16} />
          </button>
          {complete && (
            <button className="text-action open-comparison" onClick={() => setMove(true)}>
              查看票價 <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>
      {editing !== null && (
        <LegEditor
          values={initial}
          legs={legs.map(({ origin, destination, date }) => ({ origin, destination, date }))}
          index={editing}
          label={columns[editing]?.label ?? '新增航段'}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            setEditing(null);
            refresh();
            onUpdate(next);
          }}
        />
      )}
      <BookingQuotes requests={requests} selected={selected} results={results} together={together}>
        <FlightOperations selected={selected} listed={listed}>
          <div className="planner">
            <div className="leg-board" ref={board} aria-label="各航段航班">
              {columns.map(({ label, selectedOffer: offer, ...leg }, i) => {
                const { data, at, enabled, error, retry, key, progress } = results[i];
                // Several legs are searched as one ticket, so one leg can leave all of them empty.
                const noTicket = tripType === 'multi_city' && !i && data?.offers.length === 0;
                const stuck = results.slice(0, i).findIndex((r) => r.data?.offers.length === 0);
                const active = index === i;
                const prev = columns[i - 1];
                const route = wide && offer ? flownRoute(offer) : leg;
                const origin = placeName(route.origin);
                const destination = placeName(route.destination);
                return (
                  <section
                    key={i}
                    tabIndex={-1}
                    className="leg"
                    aria-label={label}
                    aria-current={active ? 'step' : undefined}
                  >
                    <header className={offer ? 'leg-heading selected' : 'leg-heading'}>
                      <button
                        className="edit-leg"
                        aria-label={'修改' + label + '航線與日期'}
                        title={`修改${placeName(leg.origin)} → ${placeName(leg.destination)}的航線與日期`}
                        onClick={() => setEditing(i)}
                      ></button>
                      {i === 0 && tripType !== 'multi_city' && initial.origin !== initial.destination && (
                        <button
                          className={
                            'reverse-legs icon ' + (tripType === 'one_way' ? 'single' : '')
                          }
                          aria-label="反轉航線"
                          title="反轉航線，保留日期"
                          onClick={() =>
                            onUpdate({
                              ...initial,
                              origin: initial.destination,
                              destination: initial.origin,
                            })
                          }
                        >
                          <ArrowLeftRight size={18} />
                        </button>
                      )}
                      <b className="leg-label">
                        {offer && <Check size={14} />}
                        {label}
                      </b>
                      <h2 aria-label={origin + ' → ' + destination}>
                        <LegPlace code={route.origin} />
                        <span className="leg-direction" aria-hidden="true">
                          <Plane size={18} />
                        </span>
                        <LegPlace code={route.destination} />
                        <Pencil size={15} aria-hidden="true" />
                      </h2>
                      <time className="leg-day" dateTime={leg.date}>
                        <CalendarDays size={16} aria-hidden="true" />
                        {formatDateShortWithWeekday(leg.date)}
                      </time>
                      {tripType === 'round_trip' && (
                        <CabinMenu
                          label={label + '艙等'} segment value={requests[i].cabinClass}
                          onChange={(value) => onUpdate(changeCabin(initial, value, i))}
                        />
                      )}
                    </header>
                    {results[i].lost && (
                      <p className="missing-flight" role="alert">
                        換成 {initial.currency} 後找不到原本的{label}航班，請重新選擇。
                      </p>
                    )}
                    <FilterBar
                      searchKey={key}
                      stars={stars}
                      starUnavailable={data?.meta.starError}
                      previous={prev?.selectedOffer}
                      previousDestination={openJaw ? undefined : prev?.destination}
                      offers={data?.offers}
                      areas={progress && wideEnds[i]}
                      remaining={!progress?.waiting || progress.closer ? progress?.remaining : undefined}
                      showAirportNames={wide}
                      onAirport={progress && ((end, code, opposite) => lookCloser(i, end, code, opposite))}
                      status={
                        progress && (
                          <AreaStatus
                            {...progress}
                            both={wideEnds[i].origin && wideEnds[i].destination}
                          />
                        )
                      }
                      leg={leg}
                      filters={filters[i]}
                      sort={filters[i].sort}
                      ends={filters[i].ends}
                      change={(patch) => setSettings((old) => ({
                        ...old, [i]: { ...filters[i], ...patch },
                      }))}
                      setSlot={(slot) => onUpdate(slotChange(initial, i, slot))}
                      adults={adults}
                      selected={offer}
                      onSelect={(chosen) => choose(i, chosen)}
                    >
                      {data ? (
                        <div className="empty" role="status">
                          {noTicket ? (
                            <>
                              <p>這 {legs.length} 段合併查價時沒有報價</p>
                              <small>
                                {'各段分開可能仍有航班。請調整其中一段的日期或機場，或改用單程逐段查詢。'}
                              </small>
                            </>
                          ) : (
                            <p>{progress?.remaining?.size
                              ? '目前查到的航線沒有航班，可點選機場補查。'
                              : data.meta.notice ?? '找不到符合條件的航班'}</p>
                          )}
                          {at && !data.offers.length && !progress?.remaining?.size && (
                            <small>
                              {at.toLocaleTimeString('zh-TW', { hour12: false })} 查詢完成
                            </small>
                          )}
                          <button className="text-action" onClick={onEdit}>
                            修改搜尋條件
                          </button>
                        </div>
                      ) : !enabled ? (
                        <div className="waiting" role="status">
                          <Plane size={23} />
                          <p>
                            {stuck < 0
                              ? `選好${prev.label}後，自動載入航班`
                              : '前面的航段沒有結果，調整行程後會重新查詢'}
                          </p>
                        </div>
                      ) : error ? (
                        <div className="empty">
                          <p className="error" role="alert">
                            {error}
                          </p>
                          {!split && i > 0 && (
                            <button className="text-action" onClick={() => showLeg(i - 1)}>
                              改選上一段
                            </button>
                          )}
                          {retry && (
                            <button className="text-action" onClick={retry}>
                              重新查詢
                            </button>
                          )}
                          {provider === 'serpapi' && (
                            <button className="text-action" onClick={onMock}>
                              改用模擬票價
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="empty" role="status">
                          <LoaderCircle className="spin" size={22} />
                          正在查詢航班…
                        </div>
                      )}
                    </FilterBar>
                  </section>
                );
              })}
            </div>
            <aside className="sidebar" aria-label="旅程與票價" ref={sidebar} tabIndex={-1}>
              <ItineraryTimeline
                columns={columns}
                activeLegIndex={index}
                onSelectLegToEdit={showLeg}
              />
              {complete && current ? (
                <ItineraryComparePanel
                  key={JSON.stringify(columns.map((c, i) => [results[i].key, c.selectedOffer?.id]))}
                  flights={chosen}
                  base={requests[fareIndex]}
                  finalOffer={current}
                  insights={results[fareIndex].data?.priceInsights}
                  split={
                    split
                      ? {
                          total: ticketTotal(chosen),
                          tickets: chosen.map((_, i) => ({
                            label: columns[i].label,
                            cabin: cabins[requests[i].cabinClass],
                          })),
                          index: ticket,
                          onSelect: setTicket,
                          comparison: openJaw
                            ? compareAirports(comparisonSide(0), comparisonSide(1))
                            : null,
                        }
                      : undefined
                  }
                />
              ) : (
                <section className="sidebar-panel pending-price" aria-label="票價比較">
                  <header className="panel-heading">
                    <h2>票價比較</h2>
                  </header>
                  <p>請先選擇{columns[index]?.label}航班。選完所有航段後可比較總價與訂票方案。</p>
                </section>
              )}
            </aside>
          </div>
        </FlightOperations>
      </BookingQuotes>
    </main>
  );
}
