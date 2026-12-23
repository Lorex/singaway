import { formatOperation } from '../utils/operations';
import { Fragment, useEffect } from 'react';
import { ArrowRight, Calculator, Clock3, Luggage, Plane } from 'lucide-react';
import { baggageSummary } from '../utils/baggage';
import { flightServices, terminalLabel } from '../utils/flightServices';
import { serviceIcons } from './FlightAmenities';
import type { FlightOffer } from '../types/flight';
import {
  extractTime,
  formatDurationCompact,
  formatPrice,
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
  const { quotes, loading, error, direction, preview, oneWay } = useBookingQuotes(offer, true);
  const { carry, checked, fares } = baggageSummary(offer, quotes, direction);
  const notes = [
    carry,
    loading ? '查詢中…' : error ? '票規查詢失敗' : checked === '' ? '託運資料未提供' : '',
    preview && quotes && '單程參考',
  ].filter(Boolean);
  return (
    <div className="route-baggage" aria-live="polite">
      <Luggage size={16} aria-hidden="true" />
      <strong>行李</strong>
      <div className="bag-rules">
        {notes.join(' · ')}
        {checked && (
          <b>
            {notes.length > 0 && ' · '}
            {checked}
          </b>
        )}
        {fares.length > 0 && (
          <table className="bag-fares" aria-label="各票價方案的行李規定">
            <thead>
              <tr>
                <th scope="col">方案</th>
                <th scope="col">{oneWay ? '單程票價' : '全程票價'}</th>
                <th scope="col">{carry === null ? '行李規定' : '託運行李'}</th>
              </tr>
            </thead>
            <tbody>
              {fares.map((fare, i) => (
                <tr key={i}>
                  <th scope="row">{fare.title}</th>
                  <td>{formatPrice(fare.price, offer.currency)}</td>
                  <td>
                    {carry === null && <span>{fare.carry || '隨身行李資料未提供'}</span>}
                    {checked === null && (
                      <span
                        className={
                          /另付|加購|另計/.test(fare.checked)
                            ? 'bag-paid'
                            : /免費|^(已)?含/.test(fare.checked)
                              ? 'bag-included'
                              : ''
                        }
                      >
                        {fare.checked || '託運資料未提供'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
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
  const operations = segments.flatMap((s) => {
    const op = lookup(s);
    const info = op && formatOperation(op);
    return info ? [s.flightNumber + ' · ' + info] : [];
  });
  const features = flightServices(offer);
  const aircraft = segments.map((s) => lookup(s)?.aircraft || s.airplane);
  const samePlane = aircraft.every((a) => a === aircraft[0]);
  const plane = samePlane
    ? aircraft[0]
    : segments.map((s, i) => [s.flightNumber, aircraft[i] || 'N/A'].join(' ')).join(' · ');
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
      {plane && (
        <span>
          <Plane size={16} aria-hidden="true" />
          {plane}
        </span>
      )}
      {features.map(({ text, flights, kinds }) => {
        if (isBaggageRule(text)) return null;
        const Icon = serviceIcons[kinds[0]];
        return (
          <span key={text}>
            {Icon && <Icon size={16} aria-hidden="true" />}
            {flights && flights + ' · '}
            {text}
          </span>
        );
      })}
      {operations.length > 0 && (
        <div className="operation-lines">
          {operations.map((info, i) => (
            <span key={i}>{info}</span>
          ))}
        </div>
      )}
    </div>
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
              <span>
                {offer.airlines.length > 1 && <span>{shortAirlineName(seg.airline)} </span>}
                {seg.flightNumber}
              </span>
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
    </div>
  );
}
