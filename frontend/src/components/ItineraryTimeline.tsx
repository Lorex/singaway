import { BaggageInfo } from './BaggageInfo';
import { HoverInfo } from './HoverInfo';
import { useBookingQuotes } from './BookingQuotes';
import { baggageSummary } from '../utils/baggage';
import { cabinSummary } from '../utils/cabin';
import { Fragment, useState } from 'react';
import { AlertTriangle, CalendarDays, ChevronDown, ChevronUp, Clock3 } from 'lucide-react';
import type { FlightOffer, FlightSegment, Layover, MultiCityLeg } from '../types/flight';
import {
  extractDate,
  extractTime,
  formatDateShortWithWeekday,
  formatDuration,
  getAirportNameZh,
  getDayOffset,
  shortAirlineName,
} from '../utils/format';
import { useOperations } from './FlightOperations';
import { terminalLabel } from '../utils/flightServices';
import { placeName } from '../utils/places';
import {
  evaluateInternalLayover,
  evaluateLegGap,
  formatGapDuration,
  formatShortDateTime,
  type LegGapAssessment,
} from '../utils/timelineValidation';

interface Column extends MultiCityLeg {
  label: string;
  selectedOffer?: FlightOffer;
}

interface Props {
  columns: Column[];
  activeLegIndex: number;
  onSelectLegToEdit: (index: number) => void;
}

function TimelinePoint({
  segment,
  arrival = false,
}: {
  segment: FlightSegment;
  arrival?: boolean;
}) {
  const code = arrival ? segment.destinationCode : segment.originCode;
  const airport = getAirportNameZh(code);
  const terminal = useOperations().terminal(segment, arrival);
  const dateTime = arrival ? segment.arrivalTime : segment.departureTime;
  const [date, time] = formatShortDateTime(dateTime).split(' ');
  return (
    <span className={arrival ? 'timeline-point arrival' : 'timeline-point'}>
      <span
        className="timeline-place"
        title={arrival ? segment.destinationName : segment.originName}
      >
        {airport !== code && <strong>{airport}</strong>}
        <span>
          {code}
          {terminal && ' ' + terminalLabel(terminal.terminal)}
        </span>
      </span>
      <time aria-label={(arrival ? '抵達 ' : '出發 ') + dateTime}>
        {date} <b>{time}</b>
      </time>
    </span>
  );
}

function TimelineFlight({
  offer,
  segment,
  label,
  onSelect,
}: {
  offer: FlightOffer;
  segment: FlightSegment;
  label: string;
  onSelect: () => void;
}) {
  // Reuse the selected quote only. Hovering must never initiate a paid request.
  const { quotes, direction } = useBookingQuotes(offer, false, true);
  const bags = baggageSummary(offer, quotes, direction);
  const title = [label, segment.flightNumber, cabinSummary([segment])].filter(Boolean).join(' · ');
  return (
    <HoverInfo
      className="summary-segment"
      buttonClassName="summary summary-segment"
      tipClassName="route-baggage-tip"
      label={[
        label,
        segment.originCode + ' → ' + segment.destinationCode,
        segment.flightNumber,
        '切換航班',
      ].join(' ')}
      onActivate={onSelect}
      content={<BaggageInfo title={title} {...bags} />}
    >
      <TimelinePoint segment={segment} />
      <span className="timeline-link timeline-flight">
        <span>
          {shortAirlineName(segment.airline)} {segment.flightNumber}
        </span>
        <span>{formatDuration(segment.durationMinutes)}</span>
      </span>
      <TimelinePoint segment={segment} arrival />
    </HoverInfo>
  );
}

function TimelinePause({
  gap,
  layover,
  change,
}: {
  gap?: LegGapAssessment;
  layover?: Layover;
  change?: boolean;
}) {
  const warning = gap
    ? gap.severity !== 'ok' && gap.message
    : layover && evaluateInternalLayover(layover).message;
  const duration = gap ? gap.gapMinutes : layover?.durationMinutes;
  const Icon = gap ? CalendarDays : Clock3;
  const label = gap
    ? gap.sameAirport
      ? '停留'
      : '地面銜接'
    : change
      ? '換機場'
      : layover?.overnight
        ? '過夜轉機'
        : '轉機';
  return (
    <div className={`timeline-link timeline-pause ${gap ? 'timeline-stay' : 'timeline-transfer'}`}>
      {warning ? (
        <span className={'gap ' + (gap?.severity ?? 'warning')}>
          <AlertTriangle size={14} aria-hidden="true" />
          {warning}
        </span>
      ) : (
        <span>
          <Icon size={14} aria-hidden="true" />
          {label} {duration == null ? 'N/A' : formatGapDuration(duration)}
        </span>
      )}
    </div>
  );
}

function CompactTime({ date, value }: { date: string; value: string }) {
  const offset = getDayOffset(date, value);
  return (
    <time aria-label={value}>
      {extractTime(value)}
      {offset !== 0 && (
        <sup>
          {offset > 0 && '+'}
          {offset}
        </sup>
      )}
    </time>
  );
}

function CompactFlights({ offer, gap }: { offer: FlightOffer; gap?: LegGapAssessment }) {
  const date = offer.segments[0].departureTime;
  return (
    <>
      {gap && gap.severity !== 'ok' && <span className={'gap ' + gap.severity}>{gap.message}</span>}
      {offer.segments.map((segment, j) => {
        const layover = offer.layovers[j - 1];
        const warning = layover && evaluateInternalLayover(layover).message;
        return (
          <Fragment key={j}>
            {warning && <span className="gap warning">{warning}</span>}
            <span className="summary-flight" title={segment.airline}>
              <b>{segment.flightNumber || 'N/A'}</b>
              <span>
                {segment.originCode} <CompactTime date={date} value={segment.departureTime} />
                {' → '}
                {segment.destinationCode} <CompactTime date={date} value={segment.arrivalTime} />
              </span>
            </span>
          </Fragment>
        );
      })}
    </>
  );
}

export function ItineraryTimeline({ columns, activeLegIndex, onSelectLegToEdit }: Props) {
  const [expanded, setExpanded] = useState(true);
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const minutes = columns.reduce((sum, c) => sum + (c.selectedOffer?.totalDurationMinutes ?? 0), 0);
  const flights = columns.reduce((sum, c) => sum + (c.selectedOffer?.segments.length ?? 0), 0);
  return (
    <section className={flights >= 4 ? 'timeline dense' : 'timeline'}>
      <header>
        <h2>旅程總覽</h2>
        {expanded && minutes > 0 ? (
          <small title="各航段合計，含轉機時間，不含航段間停留">{formatDuration(minutes)}</small>
        ) : (
          <small>{columns.length} 段</small>
        )}
        {flights > 0 && (
          <button
            className="text-action timeline-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? '收合' : '展開'} <Chevron size={14} aria-hidden="true" />
          </button>
        )}
      </header>
      {columns.map(({ label, origin, destination, date, selectedOffer: offer }, i) => {
        const previous = columns[i - 1];
        const gap =
          previous?.selectedOffer && offer
            ? evaluateLegGap(previous.selectedOffer, offer, previous.destination, origin)
            : undefined;
        if (!expanded || !offer?.segments.length) {
          const first = offer?.segments[0];
          const last = offer?.segments.at(-1);
          return (
            <button
              key={i}
              className={offer ? 'summary selected-leg' : 'summary pending-leg'}
              aria-current={i === activeLegIndex ? 'step' : undefined}
              onClick={() => onSelectLegToEdit(i)}
            >
              <span className="summary-number">{i + 1}</span>
              <strong>
                {placeName(first?.originCode || origin)} →{' '}
                {placeName(last?.destinationCode || destination)}
              </strong>
              <span className="summary-date">
                {formatDateShortWithWeekday(
                  first ? extractDate(first.departureTime) || date : date,
                )}
              </span>
              {offer?.segments.length ? (
                <CompactFlights offer={offer} gap={gap} />
              ) : (
                <span className="compact-time">{i === activeLegIndex ? '選擇中' : '尚未選擇'}</span>
              )}
            </button>
          );
        }
        return (
          <Fragment key={i}>
            {gap && <TimelinePause gap={gap} />}
            {offer.segments.map((segment, j) => (
              <Fragment key={j}>
                {j > 0 && (
                  <TimelinePause
                    layover={offer.layovers[j - 1]}
                    change={offer.segments[j - 1].destinationCode !== segment.originCode}
                  />
                )}
                <TimelineFlight
                  label={label}
                  offer={offer}
                  segment={segment}
                  onSelect={() => onSelectLegToEdit(i)}
                />
              </Fragment>
            ))}
          </Fragment>
        );
      })}
    </section>
  );
}
