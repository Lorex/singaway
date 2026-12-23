import { formatFlightNumber, formatOperation } from '../utils/operations';
import { Fragment, useEffect } from 'react';
import {
  ArrowRight,
  BaggageClaim,
  Calculator,
  Clock3,
  Luggage,
  Plane,
  TicketsPlane,
} from 'lucide-react';
import { HoverInfo } from './HoverInfo';
import { compactBaggage } from '../utils/baggageGuide';
import { BaggageInfo } from './BaggageInfo';
import { SpecialBaggage } from './SpecialBaggage';
import { baggageSummary } from '../utils/baggage';
import { cabinOf, cabinSummary } from '../utils/cabin';
import { isPoor, servicesByFlight, terminalLabel } from '../utils/flightServices';
import { serviceIcons } from './FlightAmenities';
import type { FlightOffer } from '../types/flight';
import {
  extractTime,
  formatDurationCompact,
  getDayOffset,
  shortAirlineName,
} from '../utils/format';
import { useOperations } from './FlightOperations';
import { useBookingQuotes } from './BookingQuotes';
import { isBaggageRule } from '../utils/fareTerms';
import { evaluateInternalLayover } from '../utils/timelineValidation';

function LocalTime({ start, value }: { start: string; value: string }) {
  const offset = getDayOffset(start, value);
  return (
    <time>
      {extractTime(value)}
      {offset !== 0 && (
        <sup>
          {offset > 0 ? '+' : ''}
          {offset}
        </sup>
      )}
    </time>
  );
}

function AirportStop({ offer, index }: { offer: FlightOffer; index: number }) {
  const prev = offer.segments[index - 1];
  const next = offer.segments[index];
  const layover = offer.layovers[index - 1];
  const transfer = Boolean(prev && next);
  const change = transfer && prev.destinationCode !== next.originCode;
  const code = prev ? prev.destinationCode : next.originCode;
  const name = prev ? prev.destinationName : next.originName;
  const { lookup, terminal: findTerminal } = useOperations();
  const incoming = prev && lookup(prev)?.arrival;
  const outgoing = next && lookup(next)?.departure;
  const showTerminal = (seg: typeof prev, arrival: boolean) => {
    const entry = seg && findTerminal(seg, arrival);
    return entry && terminalLabel(entry.terminal);
  };
  const outboundTerminal = showTerminal(next, false);
  const terminal = prev ? showTerminal(prev, true) : outboundTerminal;
  const start = offer.segments[0].departureTime;
  const tight = layover && evaluateInternalLayover(layover).severity === 'warning';

  return (
    <li className={transfer ? 'route-stop transfer' : 'route-stop'}>
      <strong className="stop-time">
        {prev && <LocalTime start={start} value={prev.arrivalTime} />}
        {transfer && <ArrowRight size={14} aria-label="轉機後出發" />}
        {next && <LocalTime start={start} value={next.departureTime} />}
      </strong>
      <span className="route-track" aria-hidden="true" />
      <span className="stop-airport">
        <b>
          {code}
          {terminal && ' ' + terminal}
          {transfer &&
            !change &&
            outboundTerminal &&
            outboundTerminal !== terminal &&
            ' → ' + outboundTerminal}
        </b>{' '}
        {name !== code && name}
        {change && (
          <>
            <br />
            <b>
              → {next.originCode}
              {outboundTerminal && ' ' + outboundTerminal}
            </b>{' '}
            {next.originName}
          </>
        )}
      </span>
      {(incoming?.gate || outgoing?.gate || incoming?.belt) && (
        <span className="stop-ops">
          {[
            incoming?.gate && '抵達門 ' + incoming.gate,
            incoming?.belt && '行李轉盤 ' + incoming.belt,
            outgoing?.gate && '登機門 ' + outgoing.gate,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
      {transfer && (
        <span className={tight || change ? 'stop-wait urgent' : 'stop-wait'}>
          <Clock3 size={14} aria-hidden="true" />
          {layover?.overnight && '過夜'}
          {change ? '換機場' : '轉機'}
          {layover && ' ' + formatDurationCompact(layover.durationMinutes)}
          {tight && '・時間緊迫'}
        </span>
      )}
    </li>
  );
}

function Baggage({ offer }: { offer: FlightOffer }) {
  const { quotes, loading, error, direction } = useBookingQuotes(offer, true);
  const { carry, checked, guide } = baggageSummary(offer, quotes, direction);
  const { hand, hold, reference } = compactBaggage(carry, checked, guide);
  const status = loading ? '查詢中…' : error ? '票規查詢失敗' : 'N/A';
  const checkedLabel = checked ? hold : status;
  return (
    <HoverInfo
      className="route-baggage"
      label={'手提 ' + hand + '，託運 ' + checkedLabel}
      content={
        <BaggageInfo
          title={[
            offer.airlines.map(shortAirlineName).join(' / '),
            cabinSummary(offer.segments),
          ].join(' ')}
          carry={carry}
          checked={checked}
          guide={guide}
          status={status}
        />
      }
    >
      <span>
        <Luggage size={16} aria-hidden="true" />
        手提 <b className={isPoor(hand) ? 'is-poor' : undefined}>{hand}</b>
      </span>
      <span>
        <BaggageClaim size={16} aria-hidden="true" />
        託運 <b className={isPoor(checkedLabel) ? 'is-poor' : undefined}>{checkedLabel}</b>
      </span>
      {reference && <small>參考</small>}
    </HoverInfo>
  );
}

function FlightServices({ offer, formula }: { offer: FlightOffer; formula: string }) {
  const { segments } = offer;
  const { lookup, inspect } = useOperations();
  useEffect(() => {
    if (offer.provider !== 'serpapi') return;
    inspect(offer, true);
    return () => inspect(offer, false);
  }, [offer, inspect]);
  const { flights, shared } = servicesByFlight(offer);
  const connecting = segments.length > 1;
  const features = (items: typeof shared) =>
    items.map(({ text, kinds }) => {
      if (isBaggageRule(text)) return null;
      const Icon = serviceIcons[kinds[0]];
      return (
        <span key={text} className={isPoor(text) ? 'is-poor' : undefined}>
          {Icon && <Icon size={16} aria-hidden="true" />}
          {text}
        </span>
      );
    });
  return (
    <div className="route-services">
      <div className="route-fare-row">
        <Baggage offer={offer} />
        {formula && (
          <span className="fare-formula">
            <Calculator size={16} aria-hidden="true" />
            {formula}
          </span>
        )}
      </div>
      {segments.map((s, i) => {
        const op = lookup(s);
        const plane = op?.aircraft || s.airplane;
        const info = op && formatOperation(op);
        return (
          <div className="leg-services" key={i}>
            {connecting && <b className="leg-tag">第 {i + 1} 段</b>}
            <div>
              <span>
                <TicketsPlane size={16} aria-hidden="true" />
                {cabinSummary([s])}
              </span>
              {plane && (
                <span>
                  <Plane size={16} aria-hidden="true" />
                  {plane}
                </span>
              )}
              {features(flights[i])}
              {info && <span>{info}</span>}
            </div>
          </div>
        );
      })}
      {features(shared).some(Boolean) && (
        <div className="leg-services">
          {connecting && <b className="leg-tag">全程</b>}
          <div>{features(shared)}</div>
        </div>
      )}
    </div>
  );
}

function OtherNumbers({ label, numbers }: { label: string; numbers: string[] }) {
  if (!numbers.length) return null;
  return (
    <small>
      {numbers.map((number, i) => (
        <span key={number}>
          {i === 0 && label + ' '}
          {formatFlightNumber(number)}
        </span>
      ))}
    </small>
  );
}

function FlightNumbers({
  segment,
  showAirline,
}: {
  segment: FlightOffer['segments'][number];
  showAirline: boolean;
}) {
  const { codeshares, marketing } = useOperations().numbers(segment);
  return (
    <span className="route-numbers">
      {showAirline && <span>{shortAirlineName(segment.airline)} </span>}
      <b>{segment.flightNumber}</b>
      <OtherNumbers label="共掛" numbers={codeshares} />
      <OtherNumbers label="銷售" numbers={marketing} />
    </span>
  );
}

export function FlightDetails({ offer, formula }: { offer: FlightOffer; formula: string }) {
  const { segments } = offer;
  if (!segments.length) return null;
  return (
    <div className="dk-detail-drawer">
      <ol
        className={segments.length <= 2 ? 'flight-route short-route' : 'flight-route'}
        aria-label="航班路線"
      >
        <AirportStop offer={offer} index={0} />
        {segments.map((seg, i) => (
          <Fragment key={i}>
            <li className="route-flight">
              <FlightNumbers segment={seg} showAirline={offer.airlines.length > 1} />
              <span className="route-track" aria-hidden="true">
                <Plane size={17} />
              </span>
              <span>{formatDurationCompact(seg.durationMinutes)}</span>
            </li>
            <AirportStop offer={offer} index={i + 1} />
          </Fragment>
        ))}
      </ol>
      <FlightServices offer={offer} formula={formula} />
      {offer.provider === 'serpapi' &&
        segments.map((seg, i) => (
          <SpecialBaggage
            key={i}
            segment={seg}
            leg={segments.length > 1 ? i + 1 : undefined}
            cabin={cabinOf(seg.travelClass) ?? offer.baggageGuide?.cabin ?? 'economy'}
          />
        ))}
    </div>
  );
}
