import '../results.css';
import { LegEditor } from './LegEditor';
import { switchTrip, slotChange, presets } from '../utils/journey';
import type { TripType } from '../types/flight';
import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Plus,
  Pencil,
  Route,
  Clock3,
  ArrowRight,
  Armchair,
  Check,
  ChevronDown,
  LoaderCircle,
  Plane,
  UserRound,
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
import { placeName } from '../utils/places';
import { AreaStatus } from './AreaResults';
import { tripNames, type SearchFormValues } from './SearchForm';
import { cabins } from '../utils/cabin';
import { FlightOperations } from './FlightOperations';
import { BookingQuotes } from './BookingQuotes';
import { FilterBar } from './FilterBar';
import { ItineraryTimeline } from './ItineraryTimeline';
import { OneTicketFare } from './OneTicketFare';
import { ItineraryComparePanel } from './ItineraryComparePanel';

interface Props {
  initial: SearchFormValues;
  provider: ProviderId;
  onEdit: () => void;
  onUpdate: (next: SearchFormValues) => void;
  onMock: () => void;
}

function CabinPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: CabinClass | 'mixed';
  onChange: (value: CabinClass) => void;
}) {
  return (
    <label className="board-choice">
      <Armchair size={15} />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as CabinClass)}
      >
        {value === 'mixed' && (
          <option disabled value="mixed">
            混合艙等
          </option>
        )}
        {Object.entries(cabins).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown size={14} />
    </label>
  );
}

export function Results({ initial, provider, onEdit, onMock, onUpdate }: Props) {
  const { tripType, adults, cabinClass } = initial;
  const { legs, requests: planned, split, openJaw } = useMemo(
    () => planSearch(initial, provider),
    [initial, provider],
  );
  const { columns: results, requests, selected, select, refresh, lookCloser } = useFlightBoard(
    planned,
    split,
    openJaw,
  );
  const wide = isWide(planned[0]);
  const wideEnds = planned.map(({ origin, destination }) => ({
    origin: !!origin?.includes(','),
    destination: !!destination?.includes(','),
  }));
  const oneTicket = openJaw ? asOneTicket(initial, selected) : undefined;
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
      else showSidebar();
    } else if (i + 1 < legs.length) showLeg(i + 1);
    else showSidebar();
  }

  function showSidebar() {
    sidebar.current?.scrollIntoView({ block: 'nearest', inline: 'end' });
    sidebar.current?.focus({ preventScroll: true });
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
          <label className="board-choice trip-picker">
            <Route size={15} />
            <select
              aria-label="行程類型"
              value={tripType}
              onChange={(e) => onUpdate(switchTrip(initial, e.target.value as TripType))}
            >
              {Object.entries(tripNames).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
          {tripType === 'multi_city' && legs.length < 4 && (
            <button className="text-action" onClick={() => setEditing(legs.length)}>
              <Plus size={15} />
              新增航段
            </button>
          )}
          <label className="board-choice">
            <UserRound size={15} />
            <select
              value={adults}
              aria-label="乘客人數"
              onChange={(e) => onUpdate({ ...initial, adults: Number(e.target.value) })}
            >
              {Array.from({ length: 9 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1} 位成人
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
          <CabinPicker
            label="全程艙等"
            value={mixedCabins(initial) ? 'mixed' : cabinClass}
            onChange={(value) => onUpdate(changeCabin(initial, value))}
          />
          {tripType === 'round_trip' && (
            <label className="board-choice preset-picker">
              <Clock3 size={15} />
              <select
                aria-label="快速時段"
                value={
                  Object.keys(presets).find((name) =>
                    presets[name].every((v, i) => initial.slots?.[i] === v),
                  ) ?? ''
                }
                onChange={(e) => onUpdate({ ...initial, slots: presets[e.target.value] ?? [] })}
              >
                <option value="">快速時段</option>
                {Object.keys(presets).map((k) => (
                  <option key={k}>{k}</option>
                ))}
                <option value="reset">清除時段</option>
              </select>
              <ChevronDown size={14} />
            </label>
          )}
          {hasOpenJaw(initial) && (
            <label className="board-choice">
              <ArrowLeftRight size={15} />
              <select
                aria-label="回程機場"
                value={initial.sameAirport ? 'same' : 'any'}
                onChange={(e) =>
                  onUpdate({ ...initial, sameAirport: e.target.value === 'same' })
                }
              >
                <option value="any">可不同機場進出</option>
                <option value="same">同機場來回</option>
              </select>
              <ChevronDown size={14} />
            </label>
          )}
          {starError && (
            <div className="error star-error" role="alert">
              {starError}
            </div>
          )}
          <small>
            {provider === 'mock' ? '模擬資料' : 'Google Flights'} · {initial.currency}{' '}
            {split ? '各段單程價 · 分開開票' : '全程參考價'}
          </small>
        </header>
        <div className="board-info">
          <h1>選擇航班</h1>
          <span role="status">
            已選 {chosen.length} / {legs.length} 段
          </span>
          {!split && chosen.length > 1 && <small>更換前段航班時，後續航段需重選</small>}
          <button className="text-action open-summary" onClick={showSidebar}>
            旅程與票價 <ArrowRight size={16} />
          </button>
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
      <BookingQuotes requests={requests} selected={selected} results={results}>
        <FlightOperations selected={selected} listed={listed} manyRoutes={wide}>
          <div className="planner">
            <div className="leg-board" ref={board} aria-label="各航段航班">
              {columns.map(({ label, selectedOffer: offer, ...leg }, i) => {
                const { data, at, enabled, error, retry, key, progress } = results[i];
                // Several legs are searched as one ticket, so one leg can leave all of them empty.
                const noTicket = tripType === 'multi_city' && !i && data?.offers.length === 0;
                const stuck = results.slice(0, i).findIndex((r) => r.data?.offers.length === 0);
                const active = index === i;
                const prev = columns[i - 1];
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
                        onClick={() => setEditing(i)}
                      ></button>
                      {i === 0 && tripType !== 'multi_city' && (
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
                          <ArrowLeftRight size={16} />
                        </button>
                      )}
                      <div className="leg-meta">
                        <b>
                          {offer && <Check size={14} />}
                          {label}
                        </b>
                        {formatDateShortWithWeekday(leg.date)}
                      </div>
                      <div className="leg-route">
                        <h2>
                          {placeName(leg.origin)} → {placeName(leg.destination)}{' '}
                          <Pencil size={13} aria-hidden="true" />
                        </h2>
                        {tripType === 'round_trip' && (
                          <CabinPicker
                            label={label + '艙等'}
                            value={requests[i].cabinClass}
                            onChange={(value) => onUpdate(changeCabin(initial, value, i))}
                          />
                        )}
                      </div>
                    </header>
                    <FilterBar
                      searchKey={key}
                      stars={stars}
                      starUnavailable={data?.meta.starError}
                      previous={prev?.selectedOffer}
                      previousDestination={openJaw ? undefined : prev?.destination}
                      offers={data?.offers}
                      areas={progress && wideEnds[i]}
                      onAirport={progress && ((ends) => lookCloser(i, ends))}
                      status={
                        progress && (
                          <AreaStatus
                            {...progress}
                            both={wideEnds[i].origin && wideEnds[i].destination}
                            found={data?.offers}
                          />
                        )
                      }
                      leg={leg}
                      direct={initial.direct}
                      slot={initial.slots?.[i] ?? 'all'}
                      setSlot={(slot) => onUpdate(slotChange(initial, i, slot))}
                      adults={adults}
                      selected={offer}
                      onSelect={(chosen) => choose(i, chosen)}
                    >
                      {data ? (
                        <div className="empty">
                          {noTicket ? (
                            <>
                              <p>找不到能一次買齊這 {legs.length} 段的機票</p>
                              <small>
                                {'各段分開可能仍有航班。請調整其中一段的日期或機場，或改用單程逐段查詢。'}
                              </small>
                            </>
                          ) : (
                            <p>{data.meta.notice ?? '找不到符合條件的航班'}</p>
                          )}
                          {at && !data.offers.length && (
                            <small>
                              {at.toLocaleTimeString('zh-TW', { hour12: false })} 查詢完成
                            </small>
                          )}
                          <button className="text-action" onClick={onEdit}>
                            修改搜尋條件
                          </button>
                        </div>
                      ) : !enabled ? (
                        <div className="waiting">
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
                  key={results[fareIndex].key + current.id}
                  base={requests[fareIndex]}
                  finalOffer={current}
                  insights={results[fareIndex].data?.priceInsights}
                  split={
                    split
                      ? {
                          total: ticketTotal(chosen),
                          tickets: chosen.map((o, i) => ({
                            label: columns[i].label,
                            price: o.price,
                            cabin: cabins[requests[i].cabinClass],
                          })),
                          index: ticket,
                          onSelect: setTicket,
                          oneTicket: oneTicket && (
                            <OneTicketFare
                              values={oneTicket}
                              provider={provider}
                              separate={ticketTotal(chosen)}
                              onOpen={() => onUpdate(oneTicket)}
                            />
                          ),
                        }
                      : undefined
                  }
                />
              ) : (
                <section className="pending-price">
                  <h2>票價比較</h2>
                  <p>選完所有航段後，這裡會顯示各平台票價與行李資訊。</p>
                </section>
              )}
            </aside>
          </div>
        </FlightOperations>
      </BookingQuotes>
    </main>
  );
}
