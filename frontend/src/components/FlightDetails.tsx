import { formatFlightNumber, formatOperation, seatMapUrl, type Operation } from '../utils/operations';
import { useEffect, type MouseEvent } from 'react';
import {
  BaggageClaim,
  Clock3,
  ExternalLink,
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
import { AirportCode, ConnectionAirports } from './AirportCode';
import { isPoor, segmentServices } from '../utils/flightServices';
import { serviceIcons } from './FlightAmenities';
import type { FlightOffer, FlightSegment } from '../types/flight';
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

/** A plain click opens a small window beside the results. Phones ignore the size and open a tab. */
function openSeatMap(event: MouseEvent<HTMLAnchorElement>) {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  const width = Math.min(1280, screen.availWidth);
  const height = Math.min(960, screen.availHeight);
  const left = Math.max(0, window.screenX + window.outerWidth - width);
  window.open(event.currentTarget.href, '_blank',
    `popup,noreferrer,width=${width},height=${height},left=${left},top=${window.screenY}`);
}

function LocalTime({ start, value }: { start: string; value: string }) {
  const offset = getDayOffset(start, value);
  return (
    <time dateTime={value}>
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

function AirportStop({ segment, start, operation, arrival = false }: {
  segment: FlightSegment;
  start: string;
  operation?: Operation;
  arrival?: boolean;
}) {
  const movement = arrival ? operation?.arrival : operation?.departure;
  const code = arrival ? segment.destinationCode : segment.originCode;
  const name = arrival ? segment.destinationName : segment.originName;
  const notes = [
    movement?.gate && (arrival ? '抵達門 ' : '登機門 ') + movement.gate,
    arrival && movement?.belt && '行李轉盤 ' + movement.belt,
  ].filter(Boolean);

  return (
    <div className="route-stop" role="group" aria-label={arrival ? '抵達' : '出發'}>
      <strong className="stop-time">
        <LocalTime start={start} value={arrival ? segment.arrivalTime : segment.departureTime} />
      </strong>
      {name !== code && <b>{name}</b>}
      <AirportCode segment={segment} arrival={arrival} />
      {!!notes.length && <span className="stop-ops">{notes.join(' · ')}</span>}
    </div>
  );
}

function Connection({ offer, index }: { offer: FlightOffer; index: number }) {
  const incoming = offer.segments[index];
  const outgoing = offer.segments[index + 1];
  const layover = offer.layovers[index];
  const change = incoming.destinationCode !== outgoing.originCode;
  const tight = layover && evaluateInternalLayover(layover).severity === 'warning';
  return (
    <div className={tight || change ? 'stop-wait urgent' : 'stop-wait'}>
      <span>
        <Clock3 size={15} aria-hidden="true" />
        {layover?.overnight && '過夜'}
        {change ? '換機場' : '轉機'}
        {layover && ' ' + formatDurationCompact(layover.durationMinutes)}
        {tight && '・時間緊迫'}
      </span>
      <ConnectionAirports incoming={incoming} outgoing={outgoing} />
    </div>
  );
}

function Baggage({ offer }: { offer: FlightOffer }) {
  const { quotes, loading, error, direction, leg, preview } = useBookingQuotes(offer, true);
  const { carry, checked, guide } = baggageSummary(offer, quotes, direction, leg);
  const { hand, hold } = compactBaggage(carry, checked, guide);
  const status = loading ? '查詢中…' : error ? '票規查詢失敗' : '未提供';
  const checkedLabel = checked ? hold : status;
  return (
    <HoverInfo
      className="route-baggage"
      label={'手提 ' + hand + '，託運 ' + checkedLabel}
      title={preview ? '行李額度 · 單程預查' : '行李額度'}
      context={[
        offer.airlines.map(shortAirlineName).join(' / '),
        offer.segments.map((s) => s.flightNumber).join(' / '),
        cabinSummary(offer.segments),
      ].filter(Boolean).join(' · ')}
      content={
        <BaggageInfo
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
    </HoverInfo>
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
  segment: FlightSegment;
  showAirline: boolean;
}) {
  const { codeshares, marketing } = useOperations().numbers(segment);
  return (
    <span className="route-numbers">
      {showAirline && <span>{shortAirlineName(segment.airline)} </span>}
      <b>{segment.flightNumber}</b>
      {segment.operatedBy && segment.operatedBy !== segment.airline && (
        <small>實際執飛 {segment.operatedBy}</small>
      )}
      <OtherNumbers label="共掛" numbers={codeshares} />
      <OtherNumbers label="銷售" numbers={marketing} />
    </span>
  );
}

type Service = ReturnType<typeof segmentServices>['shared'][number];

function ServiceItems({ items }: { items: Service[] }) {
  return items.map(({ text, kinds }) => {
    const Icon = serviceIcons[kinds[0]];
    return (
      <span key={text} className={isPoor(text) ? 'is-poor' : undefined}>
        {Icon && <Icon size={16} aria-hidden="true" />}
        {text}
      </span>
    );
  });
}

function FlightDetailContent({ offer }: { offer: FlightOffer }) {
  const { segments } = offer;
  const { lookup, inspect } = useOperations();
  useEffect(() => {
    if (offer.provider !== 'serpapi') return;
    inspect(offer, true);
    return () => inspect(offer, false);
  }, [offer, inspect]);

  const { flights, shared } = segmentServices(offer);
  const connecting = segments.length > 1;
  const start = segments[0].departureTime;
  const visible = (items: Service[]) => items.filter(({ text }) => !isBaggageRule(text));
  const common = visible(shared);

  return (
    <>
      <ol className="flight-route" aria-label="航班路線">
        {segments.map((segment, i) => {
          const op = lookup(segment);
          const plane = op?.aircraft || segment.airplane;
          const info = op && formatOperation(op);
          const seatMap = offer.provider === 'serpapi' && seatMapUrl(segment);
          const services = visible(connecting ? flights[i] : [...flights[i], ...shared]);
          return (
            <li key={i}>
              <div className="route-flight">
                <div className="route-heading">
                  {connecting && <b className="leg-tag">第 {i + 1} 段</b>}
                  <FlightNumbers segment={segment} showAirline={offer.airlines.length > 1} />
                  {i === 0 && offer.isBest && <small className="dk-badge">供應商推薦行程</small>}
                </div>
                <div className="route-path">
                  <AirportStop segment={segment} start={start} operation={op} />
                  <div className="route-duration">
                    {formatDurationCompact(segment.durationMinutes)}
                    <span className="route-track" aria-hidden="true"><Plane size={17} /></span>
                  </div>
                  <AirportStop segment={segment} start={start} operation={op} arrival />
                </div>
                <div className="leg-services">
                  <div className="service-items">
                    <span><TicketsPlane size={16} aria-hidden="true" />{cabinSummary([segment])}</span>
                    {plane && <span><Plane size={16} aria-hidden="true" />{plane}</span>}
                    {seatMap && (
                      <a href={seatMap} target="_blank" rel="noreferrer" onClick={openSeatMap}
                        aria-label={segment.flightNumber + ' 座位圖'}>
                        座位圖
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  {!!services.length && (
                    <div className="service-items"><ServiceItems items={services} /></div>
                  )}
                  {info && <span className="flight-status">{info}</span>}
                </div>
              </div>
              {i < segments.length - 1 && <Connection offer={offer} index={i} />}
            </li>
          );
        })}
      </ol>
      <div className="route-bags">
        <div className="route-allowance">
          {connecting && !!common.length && (
            <div className="service-items">
              <b className="leg-tag">全程</b>
              <ServiceItems items={common} />
            </div>
          )}
          <Baggage offer={offer} />
        </div>
        {offer.provider === 'serpapi' && <SpecialBaggage offer={offer} />}
      </div>
    </>
  );
}

export function FlightDetails({ offer }: { offer: FlightOffer }) {
  if (!offer.segments.length) return null;
  return (
    <div className="dk-detail-drawer">
      <div className="route-services">
        <FlightDetailContent offer={offer} />
      </div>
    </div>
  );
}
