import { Fragment, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Info } from 'lucide-react';
import type { FlightOffer, FlightSegment, Layover, MultiCityLeg } from '../types/flight';
import { baggageSummary, itineraryBaggage } from '../utils/baggage';
import { cabinSummary } from '../utils/cabin';
import { isPoor } from '../utils/flightServices';
import {
  extractDate,
  extractTime,
  formatDateShortWithWeekday,
  formatDurationCompact,
  getDayOffset,
  shortAirlineName,
} from '../utils/format';
import { placeName, shortAirport } from '../utils/places';
import {
  evaluateInternalLayover,
  evaluateLegGap,
  formatGapDuration,
  type LegGapAssessment,
} from '../utils/timelineValidation';
import { AirportCode } from './AirportCode';
import { BaggageInfo } from './BaggageInfo';
import { useBookingQuotes } from './BookingQuotes';
import { useOperations } from './FlightOperations';
import { HoverInfo } from './HoverInfo';

interface Column extends MultiCityLeg {
  label: string;
  selectedOffer?: FlightOffer;
}

interface Props {
  columns: Column[];
  activeLegIndex: number;
  onSelectLegToEdit: (index: number) => void;
}

function FlightTime({ date, value }: { date: string; value: string }) {
  const offset = getDayOffset(date, value);
  return (
    <time aria-label={value}>
      {extractTime(value)}
      {offset !== 0 && <sup>{offset > 0 && '+'}{offset}</sup>}
    </time>
  );
}

function Endpoint({ segment, arrival = false, compact }: {
  segment: FlightSegment;
  arrival?: boolean;
  compact: boolean;
}) {
  const code = arrival ? segment.destinationCode : segment.originCode;
  const name = shortAirport(code);
  return (
    <span className="track-row summary-end" title={arrival ? segment.destinationName : segment.originName}>
      <FlightTime
        date={segment.departureTime}
        value={arrival ? segment.arrivalTime : segment.departureTime}
      />
      <span className="summary-place">
        {name !== code && <strong>{name}</strong>}
        {compact ? (
          <small>{code}{!arrival && ' · ' + segment.flightNumber}</small>
        ) : (
          <AirportCode segment={segment} arrival={arrival} />
        )}
      </span>
    </span>
  );
}

function Pause({ gap, layover, change, compact }: {
  gap?: LegGapAssessment;
  layover?: Layover;
  change?: boolean;
  compact?: boolean;
}) {
  const warning = gap
    ? gap.severity !== 'ok' && gap.message
    : layover && evaluateInternalLayover(layover).message;
  if (compact && !warning && !change) return null;
  const duration = gap ? gap.gapMinutes : layover?.durationMinutes;
  const kind = gap ? '當地停留' :
    (layover?.overnight ? '過夜' : '') + (change ? '換機場轉機' : '轉機');
  if (warning) {
    return (
      <span className={'gap ' + (gap?.severity ?? 'warning')}>
        <AlertTriangle size={14} aria-hidden="true" />
        {gap?.kind === 'conflict' && !gap.sameAirport && gap.fromAirport && gap.toAirport &&
          `${gap.fromAirport} → ${gap.toAirport} · `}
        {change && '換機場 · '}{layover?.overnight && '過夜 · '}{warning}
      </span>
    );
  }
  return (
    <span className="timeline-pause">
      {kind} {duration == null ? '未提供' : formatGapDuration(duration).replaceAll(' ', '')}
    </span>
  );
}

function SummaryFlight({ segment, compact, mixed }: {
  segment: FlightSegment;
  compact: boolean;
  mixed: boolean;
}) {
  const { lookup } = useOperations();
  const plane = (lookup(segment)?.aircraft || segment.airplane)?.trim()
    .replace(/^(7[0-8]7)\b/, 'Boeing $1')
    .replace(/^(A(?:220|3\d{2}))\b/i, 'Airbus $1');
  return (
    <span className="track-flight">
      <Endpoint segment={segment} compact={compact} />
      {!compact && (
        <span className="track-row summary-carrier">
          <span>{formatDurationCompact(segment.durationMinutes)}</span>
          <span>
            <span>{shortAirlineName(segment.airline)} {segment.flightNumber}</span>
            {plane && !/^(?:N\/?A|unknown|[-—])$/i.test(plane) && <span>· {plane}</span>}
            {mixed && <span>· {cabinSummary([segment])}</span>}
          </span>
        </span>
      )}
      <Endpoint segment={segment} compact={compact} arrival />
    </span>
  );
}

function legDate(column: Column) {
  return extractDate(column.selectedOffer?.segments[0]?.departureTime ?? '') || column.date;
}

function SummaryLeg({ column, previous, active, expanded, mixed, onSelect }: {
  column: Column;
  previous?: Column;
  active: boolean;
  expanded: boolean;
  mixed: boolean;
  onSelect: () => void;
}) {
  const { label, origin, destination, selectedOffer: offer } = column;
  const segments = offer?.segments ?? [];
  const first = segments[0];
  const date = legDate(column);
  const previousDay = previous?.selectedOffer?.segments.at(-1)?.departureTime;
  const showDate = !previous || date !== (previousDay ? extractDate(previousDay) : legDate(previous));
  const gap = previous?.selectedOffer && offer
    ? evaluateLegGap(previous.selectedOffer, offer, previous.destination, origin)
    : undefined;
  return (
    <>
      {gap && <Pause gap={gap} compact={!expanded} />}
      <button
        type="button"
        className={expanded ? 'summary' : 'summary summary-compact'}
        aria-current={active ? 'step' : undefined}
        title={offer ? '改選' + label + '航班' : '選擇' + label + '航班'}
        onClick={onSelect}
      >
        <span className="track-row summary-head">
          <b>{label}</b>
          <span>
            {showDate && <time dateTime={date}>{formatDateShortWithWeekday(date)}</time>}
            {!first && <span>{active ? '選擇中' : '尚未選擇'}</span>}
          </span>
        </span>
        {!first && (
          <strong className="summary-pending">{placeName(origin)} → {placeName(destination)}</strong>
        )}
        {segments.map((s, j) => {
          const prev = segments[j - 1];
          const day = extractDate(s.departureTime) || date;
          const newDay = prev && day !== extractDate(prev.departureTime);
          return (
            <Fragment key={j}>
              {prev && (
                <Pause
                  layover={offer?.layovers[j - 1]}
                  change={prev.destinationCode !== s.originCode}
                  compact={!expanded}
                />
              )}
              {newDay && (
                <time className="summary-date" dateTime={day}>{formatDateShortWithWeekday(day)}</time>
              )}
              <SummaryFlight segment={s} mixed={mixed} compact={!expanded} />
            </Fragment>
          );
        })}
      </button>
    </>
  );
}

function BagRow({ offer, label }: { offer: FlightOffer; label: string }) {
  // Only observe quotes already requested by the flight list or booking panel.
  const { quotes, direction, leg } = useBookingQuotes(offer, false, true);
  const bags = baggageSummary(offer, quotes, direction, leg);
  const { hand, personal, hold } = itineraryBaggage(bags);
  const title = [label, offer.segments.map((s) => s.flightNumber).join(' / '),
    cabinSummary(offer.segments)].filter(Boolean).join(' · ');
  return (
    <tr>
      <th scope="row">
        <HoverInfo
          className="summary-bag"
          tipClassName="route-baggage-tip"
          label={label + '行李規定'}
          title="行李額度"
          context={title}
          content={<BaggageInfo handLabel={hand} {...bags} />}
        >
          {label} <Info size={14} aria-hidden="true" />
        </HoverInfo>
      </th>
      <td className={isPoor(hand) ? 'is-poor' : undefined} colSpan={personal === null ? 2 : 1}>
        {hand}
      </td>
      {personal !== null && <td className={isPoor(personal) ? 'is-poor' : undefined}>{personal}</td>}
      <td className={isPoor(hold) ? 'is-poor' : undefined}>{hold}</td>
    </tr>
  );
}

export function ItineraryTimeline({ columns, activeLegIndex, onSelectLegToEdit }: Props) {
  const [expanded, setExpanded] = useState(true);
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const minutes = columns.reduce((sum, c) => sum + (c.selectedOffer?.totalDurationMinutes ?? 0), 0);
  const segments = columns.flatMap((c) => c.selectedOffer?.segments ?? []);
  const mixed = new Set(segments.map((s) => cabinSummary([s]))).size > 1;
  return (
    <>
      <section aria-label="旅程總覽" className="sidebar-panel timeline">
        <header className="panel-heading">
          <h2>旅程總覽</h2>
          {expanded && minutes > 0 ? (
            <small title="各航段合計，含轉機時間，不含航段間停留">{formatDurationCompact(minutes)}</small>
          ) : (
            <small>{columns.length} 段</small>
          )}
          {segments.length > 0 && (
            <button
              className="text-action timeline-toggle"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? '收合' : '展開'} <Chevron size={16} aria-hidden="true" />
            </button>
          )}
        </header>
        {!segments.length && <p className="panel-caption">選取航班後，在這裡核對轉機和停留時間。</p>}
        <div className="journey-track">
          {columns.map((column, i) => (
            <SummaryLeg
              key={i}
              column={column}
              previous={columns[i - 1]}
              active={i === activeLegIndex}
              expanded={expanded}
              mixed={mixed}
              onSelect={() => onSelectLegToEdit(i)}
            />
          ))}
        </div>
      </section>
      {segments.length > 0 && (
        <section className="sidebar-panel" aria-label="行李">
          <header className="panel-heading"><h2>行李</h2></header>
          <table className="summary-bags" aria-label="各航段行李額度">
            <thead>
              <tr>
                <th scope="col" aria-label="航段" />
                <th scope="col">手提</th>
                <th scope="col" title="個人物品">個人物品</th>
                <th scope="col">託運</th>
              </tr>
            </thead>
            <tbody>
              {columns.map(({ selectedOffer, label }) => selectedOffer && (
                <BagRow key={label} label={label} offer={selectedOffer} />
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
