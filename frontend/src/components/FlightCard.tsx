import { AirportCode } from './AirportCode';
import { FarePrice } from './FarePrice';
import { useRef, useState } from 'react';
import { MoonStar, Star, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { FlightAmenities } from './FlightAmenities';
import { FlightDetails } from './FlightDetails';
import { evaluateLegGap } from '../utils/timelineValidation';
import type { FlightOffer } from '../types/flight';
import { shortAirport } from '../utils/places';
import { formatFlightNumber } from '../utils/operations';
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
  showAirportNames: boolean;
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
  showAirportNames,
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
  const depTime = firstSeg ? extractTime(firstSeg.departureTime) : '--:--';
  const arrTime = lastSeg ? extractTime(lastSeg.arrivalTime) : '--:--';
  const dayOffset =
    firstSeg && lastSeg ? getDayOffset(firstSeg.departureTime, lastSeg.arrivalTime) : 0;

  const numbers = offer.segments.map((s) => s.flightNumber).filter(Boolean);
  const flightNumbers = numbers.join('/');
  const codes = numbers.map(formatFlightNumber);

  const name = offer.airlines.map(shortAirlineName).join(' / ');
  const fare = formatPrice(offer.price, offer.currency);
  const origin = showAirportNames && firstSeg ? shortAirport(firstSeg.originCode) : '';
  const destination = showAirportNames && lastSeg ? shortAirport(lastSeg.destinationCode) : '';
  const changesAirport = offer.segments.some((s, i) =>
    i > 0 && s.originCode !== offer.segments[i - 1].destinationCode,
  );
  const stop =
    offer.stops === 0
      ? '直飛'
      : !changesAirport && offer.stops === 1 && offer.layovers[0]
        ? '經 ' + offer.layovers[0].airportCode
        : '轉機 ' + offer.stops + ' 次';

  return (
    <article ref={card} className={`dk-flight-card ${isSelected ? 'is-selected' : ''}`}>
      <div className="dk-carrier-group">
        <AirlineLogo offer={offer} />
        <div className="carrier-info">
          <div className="carrier-title">
            {offer.segments.some((s) => getDepartureTimeSlot(s.departureTime) === 'redeye') && (
              <span className="red-eye" title="紅眼班機 · 凌晨 00:00–05:59 起飛">
                <MoonStar role="img" aria-label="紅眼班機" size={15} />
              </span>
            )}
            <span className="dk-airline-name" title={offer.airlines.join(' / ')}>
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
          <div className={codes.length > 2 ? 'carrier-meta many-flights' : 'carrier-meta'}>
            {name && codes.length > 0 && (
              <span className="carrier-numbers" title={codes.join(' / ')}>
                {codes[0]}
                {codes.length > 1 && (
                  <>
                    <span className="following-flights"> / {codes.slice(1).join(' / ')}</span>
                    <span className="flight-count"> 等 {codes.length} 班</span>
                  </>
                )}
              </span>
            )}
            <FlightAmenities offer={offer} name={name || flightNumbers} />
          </div>
        </div>
      </div>
      <div className="dk-flight-path">
        <div className="flight-endpoint">
          <strong>{depTime}</strong>
          <small title={firstSeg?.originName}>
            {origin && <b>{origin}</b>}
            {firstSeg && <AirportCode segment={firstSeg} />}
          </small>
        </div>
        <div className="dk-path-middle">
          <span>{formatDurationCompact(offer.totalDurationMinutes)}</span>
          <i aria-hidden="true" />
          <span className={offer.stops === 0 ? 'is-direct' : 'is-stop'}>
            {changesAirport ? <b className="airport-change">{stop} · 換機場</b> : stop}
          </span>
        </div>
        <div className="flight-endpoint">
          <strong>
            {arrTime}
            {dayOffset > 0 && (
              <sup title={dayOffset === 1 ? '隔天抵達' : dayOffset + ' 天後抵達'}>+{dayOffset}</sup>
            )}
          </strong>
          <small title={lastSeg?.destinationName}>
            {destination && <b>{destination}</b>}
            {lastSeg && <AirportCode segment={lastSeg} arrival />}
          </small>
        </div>
      </div>
      <span className={lowest ? 'price lowest' : 'price'}>
        <FarePrice standalone lowest={lowest} price={offer.price} currency={offer.currency} adults={adults} />
      </span>
      <button
        className="choose"
        aria-pressed={isSelected}
        aria-label={`選擇 ${name} ${flightNumbers} ${origin}${depTime} 至 ${destination}${arrTime} ${dayOffset > 0 ? `加 ${dayOffset} 天 ` : ''}${fare}`}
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
        詳情{detailsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {gap && gap.severity !== 'ok' && <div className={'gap ' + gap.severity}>{gap.message}</div>}
      {detailsOpen && <FlightDetails offer={offer} />}
    </article>
  );
}
