import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Leaf,
  Loader2,
  Luggage,
  Plane,
  Sparkles,
  Store,
} from 'lucide-react';
import { fetchBookingOptions } from '../api/client';
import type {
  BookingOption,
  FlightOffer,
  FlightSearchRequest,
} from '../types/flight';
import {
  extractTime,
  formatDuration,
  formatPrice,
  getAirlineInitials,
  getDayOffset,
  submitPostBookingLink,
} from '../utils/format';

interface FlightCardProps {
  offer: FlightOffer;
  index: number;
  searchRequest: FlightSearchRequest;
  step: 'outbound' | 'return';
  onSelectOutbound?: (offer: FlightOffer) => void;
}

export function FlightCard({
  offer,
  index,
  searchRequest,
  step,
  onSelectOutbound,
}: FlightCardProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingOptions, setBookingOptions] = useState<BookingOption[] | null>(null);
  const [bookingCached, setBookingCached] = useState(false);
  const [bookingFallbackUrl, setBookingFallbackUrl] = useState<string | null>(offer.bookingUrl);

  const firstSeg = offer.segments[0];
  const lastSeg = offer.segments[offer.segments.length - 1];
  const depTime = firstSeg ? extractTime(firstSeg.departureTime) : '--:--';
  const arrTime = lastSeg ? extractTime(lastSeg.arrivalTime) : '--:--';
  const dayOffset = firstSeg && lastSeg ? getDayOffset(firstSeg.departureTime, lastSeg.arrivalTime) : 0;

  const flightNumbers = offer.segments
    .map((s) => s.flightNumber)
    .filter(Boolean)
    .join(' · ');

  const isSelectOutboundStep =
    step === 'outbound' &&
    searchRequest.tripType === 'round_trip' &&
    Boolean(offer.departureToken) &&
    Boolean(onSelectOutbound);

  const handleToggleBooking = async () => {
    const nextOpen = !bookingOpen;
    setBookingOpen(nextOpen);
    if (!nextOpen || bookingOptions !== null || !offer.bookingToken) {
      return;
    }

    setBookingLoading(true);
    setBookingError(null);
    try {
      const response = await fetchBookingOptions({
        ...searchRequest,
        bookingToken: offer.bookingToken,
      });
      setBookingOptions(response.options);
      setBookingCached(response.meta.cached);
      if (response.meta.googleFlightsUrl) {
        setBookingFallbackUrl(response.meta.googleFlightsUrl);
      }
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : '取得各平台票價失敗');
    } finally {
      setBookingLoading(false);
    }
  };

  const handleOpenOption = (opt: BookingOption) => {
    const targetUrl = opt.bookingUrl ?? bookingFallbackUrl;
    if (!targetUrl) return;
    if (opt.postData) {
      submitPostBookingLink(targetUrl, opt.postData);
    } else {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const lowestOptionPrice =
    bookingOptions && bookingOptions.length > 0 ? bookingOptions[0].price : null;

  return (
    <article
      className={`flight-card ${offer.isBest ? 'is-best' : ''}`}
      style={{ animationDelay: `${Math.min(index * 45, 320)}ms` }}
    >
      <div className="flight-card-main">
        <div className="flight-itinerary">
          <div className="airline-row">
            {offer.airlineLogo ? (
              <img
                src={offer.airlineLogo}
                alt={offer.airlines[0] ?? ''}
                className="airline-logo"
                loading="lazy"
              />
            ) : (
              <span className="airline-monogram" aria-hidden="true">
                {getAirlineInitials(offer.airlines[0] ?? 'FL')}
              </span>
            )}
            <div className="airline-info">
              <span className="airline-name">{offer.airlines.join(' / ')}</span>
              {flightNumbers && <span className="flight-numbers tabular">{flightNumbers}</span>}
            </div>
            {offer.isBest && (
              <span className="best-tag">
                <Sparkles size={12} aria-hidden="true" />
                推薦
              </span>
            )}
          </div>

          <div className="timeline-row">
            <div className="time-block">
              <span className="time-large tabular">{depTime}</span>
              <span className="airport-code">{firstSeg?.originCode ?? searchRequest.origin}</span>
            </div>

            <div className="track-block">
              <span className="duration-text tabular">{formatDuration(offer.totalDurationMinutes)}</span>
              <div className="track-line">
                <span className="track-dot" />
                <span className="track-dash" />
                {offer.stops > 0 && <span className="track-stop-dot" />}
                <span className="track-dash" />
                <Plane size={13} className="track-plane" aria-hidden="true" />
              </div>
              <span className={`stops-text ${offer.stops === 0 ? 'is-direct' : ''}`}>
                {offer.stops === 0
                  ? '直飛'
                  : `轉機 ${offer.stops} 次 · ${offer.layovers.map((l) => l.airportCode).join(', ')}`}
              </span>
            </div>

            <div className="time-block time-block-end">
              <span className="time-large tabular">
                {arrTime}
                {dayOffset > 0 && <sup className="day-offset">+{dayOffset}</sup>}
              </span>
              <span className="airport-code">{lastSeg?.destinationCode ?? searchRequest.destination}</span>
            </div>
          </div>

          <div className="flight-footer-actions">
            <button
              type="button"
              className="ghost-link-btn"
              onClick={() => setDetailsOpen((prev) => !prev)}
            >
              {detailsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              航班明細
            </button>
            {offer.carbonEmissions && (
              <span
                className={`carbon-tag tabular ${
                  offer.carbonEmissions.differencePercent <= -5 ? 'is-green' : ''
                }`}
                title={`此航線平均碳排 ${offer.carbonEmissions.typicalKg} kg`}
              >
                <Leaf size={12} aria-hidden="true" />
                {offer.carbonEmissions.thisFlightKg} kg CO₂
                {offer.carbonEmissions.differencePercent !== 0 &&
                  ` (${offer.carbonEmissions.differencePercent > 0 ? '+' : ''}${offer.carbonEmissions.differencePercent}%)`}
              </span>
            )}
          </div>
        </div>

        <div className="flight-price-stub">
          <div className="price-stack">
            <span className="price-label">
              {searchRequest.tripType === 'round_trip' ? '來回含稅' : '單程含稅'}
            </span>
            <strong className="price-figure tabular">
              {formatPrice(offer.price, offer.currency)}
            </strong>
          </div>

          {isSelectOutboundStep ? (
            <button
              type="button"
              className="stub-primary-btn"
              onClick={() => onSelectOutbound?.(offer)}
            >
              選擇此去程
            </button>
          ) : offer.bookingToken ? (
            <button
              type="button"
              className={`stub-primary-btn ${bookingOpen ? 'is-open' : ''}`}
              onClick={handleToggleBooking}
            >
              <Store size={14} aria-hidden="true" />
              {bookingOpen ? '收合平台比價' : '比較各平台票價'}
            </button>
          ) : offer.bookingUrl ? (
            <a
              href={offer.bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="stub-secondary-btn"
            >
              前往 Google Flights
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </div>

      {detailsOpen && (
        <div className="flight-details-drawer">
          {offer.segments.map((seg, segIdx) => {
            const layover = offer.layovers[segIdx];
            return (
              <div key={`${seg.flightNumber}-${segIdx}`} className="segment-block">
                <div className="segment-row">
                  <div className="segment-times tabular">
                    <span>{extractTime(seg.departureTime)}</span>
                    <span className="segment-dur">{formatDuration(seg.durationMinutes)}</span>
                    <span>{extractTime(seg.arrivalTime)}</span>
                  </div>
                  <div className="segment-route">
                    <div className="segment-airport">
                      <strong>{seg.originCode}</strong> {seg.originName}
                    </div>
                    <div className="segment-meta">
                      {seg.airline} · {seg.flightNumber}
                      {seg.airplane ? ` · ${seg.airplane}` : ''}
                      {seg.legroom ? ` · 椅距 ${seg.legroom}` : ''}
                    </div>
                    <div className="segment-airport">
                      <strong>{seg.destinationCode}</strong> {seg.destinationName}
                    </div>
                    {seg.extensions.length > 0 && (
                      <div className="segment-extensions">
                        {seg.extensions.map((ext, extIdx) => (
                          <span key={extIdx} className="ext-chip">
                            {ext}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {layover && (
                  <div className="layover-bar">
                    <Clock size={13} aria-hidden="true" />
                    <span>
                      於 {layover.airportName || layover.airportCode}（{layover.airportCode}）轉機，停留{' '}
                      {formatDuration(layover.durationMinutes)}
                    </span>
                    {layover.overnight && <span className="overnight-badge">過夜轉機</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {bookingOpen && (
        <div className="booking-compare-drawer">
          <div className="booking-compare-header">
            <h3>各平台訂票報價比較</h3>
            {bookingCached && <span className="mini-cache-tag">快取命中</span>}
          </div>

          {bookingLoading ? (
            <div className="booking-loading">
              <Loader2 size={16} className="spin" aria-hidden="true" />
              正在取得各訂票平台即時報價...
            </div>
          ) : bookingError ? (
            <div className="booking-error">
              <p>{bookingError}</p>
              {bookingFallbackUrl && (
                <a href={bookingFallbackUrl} target="_blank" rel="noopener noreferrer" className="text-link">
                  改前往 Google Flights 查看 <ExternalLink size={12} />
                </a>
              )}
            </div>
          ) : bookingOptions && bookingOptions.length > 0 ? (
            <ul className="booking-list">
              {bookingOptions.map((opt, optIdx) => {
                const isLowest =
                  lowestOptionPrice !== null &&
                  opt.price !== null &&
                  opt.price === lowestOptionPrice;
                return (
                  <li key={`${opt.bookWith}-${optIdx}`} className="booking-row">
                    <div className="booking-vendor">
                      <div className="booking-vendor-title">
                        <strong>{opt.bookWith}</strong>
                        <span className={`vendor-type-tag ${opt.isAirline ? 'is-airline' : ''}`}>
                          {opt.isAirline ? '航空公司' : '訂票平台'}
                        </span>
                        {isLowest && <span className="lowest-tag">最低</span>}
                        {opt.separateTickets && <span className="separate-tag">分開開票</span>}
                      </div>
                      {opt.baggagePrices.length > 0 && (
                        <div className="booking-baggage">
                          <Luggage size={12} aria-hidden="true" />
                          <span>{opt.baggagePrices.join(' · ')}</span>
                        </div>
                      )}
                    </div>
                    <div className="booking-cta">
                      <span className="booking-price tabular">
                        {formatPrice(opt.price, opt.currency)}
                      </span>
                      <button
                        type="button"
                        className="go-book-btn"
                        onClick={() => handleOpenOption(opt)}
                        disabled={!opt.bookingUrl && !bookingFallbackUrl}
                      >
                        前往訂票
                        <ExternalLink size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="booking-empty">
              <span>目前未取得額外訂票平台報價。</span>
              {bookingFallbackUrl && (
                <a href={bookingFallbackUrl} target="_blank" rel="noopener noreferrer" className="text-link">
                  前往 Google Flights 檢視 <ExternalLink size={12} />
                </a>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
