import { useOperations } from './FlightOperations';
import { fareFormula } from './FarePrice';
import { useRef, useState } from 'react';
import { MoonStar, Star, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { FlightAmenities } from './FlightAmenities';
import { terminalLabel, terminalName } from '../utils/flightServices';
import { FlightDetails } from './FlightDetails';
import { evaluateLegGap } from '../utils/timelineValidation';
import type { FlightOffer } from '../types/flight';
import { shortAirport } from '../utils/places';
import {
  extractTime,
  formatDurationCompact,
  formatPrice,
  getAirlineInitials,
  getDayOffset,
  getDepartureTimeSlot,
  shortAirlineName,
} from '../utils/format';

interface FlightCardProps {
  offer: FlightOffer;
  adults: number;
  previous?: FlightOffer;
  previousDestination?: string;
  fallbackOrigin: string;
  /** Ends to name, where the list covers several airports. */
  named?: { origin: boolean; destination: boolean };
  isSelected: boolean;
  starred: boolean;
  starDisabled?: boolean;
  onToggleStar: (offer: FlightOffer) => void;
  lowest?: boolean;
  onSelect: (offer: FlightOffer) => void;
}

const localLogos = new Set(['BR', 'CI', 'JX', 'IT', 'MM', 'NH', 'CX', 'SQ']);

function AirlineLogo({ offer }: { offer: FlightOffer }) {
  const [failed, setFailed] = useState<string[]>([]);
  const first = offer.segments[0];
  const code = first?.flightNumber
    .trim()
    .match(/^([A-Z0-9]{2})\s*\d/i)?.[1]
    .toUpperCase();
  const local = code && localLogos.has(code) ? '/airlines/' + code + '.png' : null;
  const src = [offer.airlineLogo, first?.airlineLogo, local].find(
    (url) => url && !failed.includes(url),
  );
  return src ? (
    <img
      className="dk-airline-logo"
      src={src}
      alt=""
      onError={() => setFailed((prev) => [...prev, src])}
    />
  ) : (
    <span className="dk-logo-mono" aria-hidden="true">
      {code || getAirlineInitials(offer.airlines[0] ?? 'FL')}
    </span>
  );
}

export function FlightCard({
  offer,
  adults,
  previous,
  previousDestination,
  fallbackOrigin,
  named,
  isSelected,
  starred,
  starDisabled,
  onToggleStar,
  lowest = false,
  onSelect,
}: FlightCardProps) {
  const card = useRef<HTMLElement>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const gap =
    previous &&
    previousDestination &&
    evaluateLegGap(previous, offer, previousDestination, fallbackOrigin);
  const firstSeg = offer.segments[0];
  const lastSeg = offer.segments[offer.segments.length - 1];
  const { terminal, terminalPending } = useOperations();
  const from = firstSeg && terminal(firstSeg);
  const to = lastSeg && terminal(lastSeg, true);
  const label = (entry: typeof from, seg?: typeof firstSeg) =>
    !entry && seg && terminalPending(seg) ? '…' : terminalLabel(entry?.terminal);
  const originTerminal = label(from, firstSeg);
  const destinationTerminal = label(to, lastSeg);
  const depTime = firstSeg ? extractTime(firstSeg.departureTime) : '--:--';
  const arrTime = lastSeg ? extractTime(lastSeg.arrivalTime) : '--:--';
  const dayOffset =
    firstSeg && lastSeg ? getDayOffset(firstSeg.departureTime, lastSeg.arrivalTime) : 0;

  const flightNumbers = offer.segments
    .map((s) => s.flightNumber)
    .filter(Boolean)
    .join('/');

  const name = offer.airlines.map(shortAirlineName).join(' / ');
  const stop =
    offer.stops === 0
      ? '直飛'
      : offer.stops === 1 && offer.layovers[0]
        ? '經 ' + offer.layovers[0].airportCode
        : '轉機 ' + offer.stops + ' 次';

  return (
    <article ref={card} className={`dk-flight-card ${isSelected ? 'is-selected' : ''}`}>
      <div className="dk-carrier-group">
        <AirlineLogo offer={offer} />
        <div className="carrier-info">
          <div className="carrier-title">
            <span className="dk-airline-name" title={offer.airlines.join(' / ')}>
              {offer.segments.some((s) => getDepartureTimeSlot(s.departureTime) === 'redeye') && (
                <span className="red-eye" title="紅眼班機 · 凌晨 00:00–05:59 起飛">
                  <MoonStar role="img" aria-label="紅眼班機" size={15} />
                </span>
              )}
              {name || flightNumbers}
            </span>
            {offer.starKey && (
              <button
                type="button"
                className="flight-star"
                aria-label={'星號航班 ' + flightNumbers}
                aria-pressed={starred}
                aria-disabled={starDisabled}
                title={(starred ? '取消星號 ' : '加上星號並置頂 ') + flightNumbers}
                onClick={() => {
                  if (!starDisabled) onToggleStar(offer);
                }}
              >
                <Star size={17} aria-hidden="true" />
              </button>
            )}
          </div>
          <FlightAmenities offer={offer} name={name || flightNumbers} />
        </div>
      </div>
      <div className="dk-flight-path">
        <div className="flight-endpoint">
          <strong>{depTime}</strong>
          <small
            title={(firstSeg?.originName || '') + ' · 出發' + terminalName(originTerminal)}
          >
            {named?.origin && firstSeg && <b>{shortAirport(firstSeg.originCode)}</b>}
            {firstSeg?.originCode}
            <span aria-label="出發航廈" title={from?.usual ? '常用航廈，請以當日公告為準' : undefined}>
              {originTerminal}
            </span>
          </small>
        </div>
        <div className="dk-path-middle">
          <span>{formatDurationCompact(offer.totalDurationMinutes)}</span>
          <i aria-hidden="true" />
          <span className={offer.stops === 0 ? 'is-direct' : 'is-stop'}>{stop}</span>
        </div>
        <div className="flight-endpoint">
          <strong>
            {arrTime}
            {dayOffset > 0 && <sup>+{dayOffset}</sup>}
          </strong>
          <small
            title={
              (lastSeg?.destinationName || '') + ' · 抵達' + terminalName(destinationTerminal)
            }
          >
            {named?.destination && lastSeg && <b>{shortAirport(lastSeg.destinationCode)}</b>}
            {lastSeg?.destinationCode}
            <span aria-label="抵達航廈" title={to?.usual ? '常用航廈，請以當日公告為準' : undefined}>
              {destinationTerminal}
            </span>
          </small>
        </div>
      </div>
      <span className={lowest ? 'price lowest' : 'price'} title={lowest ? '本段最低價' : undefined}>
        <strong>{formatPrice(offer.price, offer.currency)}</strong>
      </span>
      <button
        className="choose"
        aria-pressed={isSelected}
        aria-label={`選擇 ${name} ${flightNumbers} ${depTime} 至 ${arrTime} ${formatPrice(offer.price, offer.currency)}`}
        onClick={() => onSelect(offer)}
      >
        {isSelected ? (
          <>
            <Check size={15} />
            已選
          </>
        ) : (
          '選擇'
        )}
      </button>
      <button
        type="button"
        className="dk-detail-btn"
        aria-expanded={detailsOpen}
        aria-label={flightNumbers + ' 航班詳情'}
        onClick={() => {
          setDetailsOpen(!detailsOpen);
          if (!detailsOpen) {
            requestAnimationFrame(() =>
              card.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
            );
          }
        }}
      >
        詳情{detailsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {gap && gap.severity !== 'ok' && <div className={'gap ' + gap.severity}>{gap.message}</div>}
      {detailsOpen && (
        <FlightDetails
          offer={offer}
          formula={fareFormula({ price: offer.price, currency: offer.currency, adults })}
        />
      )}
    </article>
  );
}
