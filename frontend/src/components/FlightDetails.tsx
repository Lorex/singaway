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
import { cabinSummary } from '../utils/cabin';
import { AirportCode } from './AirportCode';
import { isPoor, servicesByFlight } from '../utils/flightServices';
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
  const { lookup } = useOperations();
  const incoming = prev && lookup(prev)?.arrival;
  const outgoing = next && lookup(next)?.departure;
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
          <AirportCode
            segment={prev ?? next}
            arrival={!!prev}
            onward={transfer && !change ? next : undefined}
          />
        </b>{' '}
        {name !== code && name}
        {change && (
          <>
            <br />
            <b>
              → <AirportCode segment={next} />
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
  const { quotes, loading, error, direction, leg } = useBookingQuotes(offer, true);
  const { carry, checked, guide } = baggageSummary(offer, quotes, direction, leg);
  const { hand, hold, reference } = compactBaggage(carry, checked, guide);
  const status = loading ? '查詢中…' : error ? '票規查詢失敗' : '未提供';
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
  const cabins = segments.map((s) => cabinSummary([s]));
  const planes = segments.map((s) => lookup(s)?.aircraft || s.airplane);
  const commonCabin = connecting && cabins.every((c) => c === cabins[0]);
  const commonPlane = connecting && planes.every((p) => p === planes[0]);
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
      {(commonCabin || (commonPlane && planes[0]) || features(shared).some(Boolean)) && (
        <div className="leg-services">
          {connecting && <b className="leg-tag">全程</b>}
          <div>
            {commonCabin && <span><TicketsPlane size={16} />{cabins[0]}</span>}
            {commonPlane && planes[0] && <span><Plane size={16} />{planes[0]}</span>}
            {features(shared)}
          </div>
        </div>
      )}
      {segments.map((s, i) => {
        const op = lookup(s);
        const info = op && formatOperation(op);
        const plane = !commonPlane && planes[i];
        const items = features(flights[i]);
        if (commonCabin && !plane && !info && !items.some(Boolean)) return null;
        return (
          <div className="leg-services" key={i}>
            {connecting && <b className="leg-tag">第 {i + 1} 段</b>}
            <div>
              {!commonCabin && <span><TicketsPlane size={16} />{cabins[i]}</span>}
              {plane && <span><Plane size={16} />{plane}</span>}
              {items}
              {info && <span>{info}</span>}
            </div>
          </div>
        );
      })}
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
      {offer.provider === 'serpapi' && <SpecialBaggage offer={offer} />}
    </div>
  );
}
