import { FarePrice } from './FarePrice';
import { useState } from 'react';
import { ChevronRight, ExternalLink, Loader2, Columns2 } from 'lucide-react';
import type { FlightOffer, FlightSearchRequest, PriceInsights } from '../types/flight';
import { useBookingQuotes } from './BookingQuotes';
import { FareComparison, openBooking } from './FareComparison';
import { formatPrice } from '../utils/format';

interface Props {
  base: FlightSearchRequest;
  finalOffer: FlightOffer;
  insights?: PriceInsights | null;
  split?: {
    index: number;
    total: number | null;
    tickets: { label: string; cabin: string; price: number | null }[];
    onSelect: (index: number) => void;
  };
}

export function ItineraryComparePanel({ base, finalOffer, insights, split }: Props) {
  const { loading, error, quotes } = useBookingQuotes(finalOffer);
  const [focused, setFocused] = useState<number | null>(null);
  const options = quotes?.options ?? [];
  const fallbackUrl = quotes?.meta.googleFlightsUrl ?? finalOffer.bookingUrl;
  const lowestOptionPrice = options.length > 0 ? options[0].price : null;

  return (
    <section className="compare" aria-live="polite">
      <div className="compare-heading">
        <h2>票價比較</h2>
        {!loading && !error && (
          <button onClick={() => setFocused(-1)}>
            <Columns2 size={14} />
            方案與費用
          </button>
        )}
      </div>
      {focused !== null && (
        <FareComparison
          options={
            options.length
              ? options
              : [
                  {
                    bookWith: finalOffer.airlines.join(' / ') || 'N/A',
                    isAirline: false,
                    price: finalOffer.price,
                    currency: finalOffer.currency,
                    baggagePrices: [],
                    separateTickets: false,
                    bookingUrl: fallbackUrl,
                    postData: null,
                    extensions: finalOffer.extensions,
                  },
                ]
          }
          focused={focused}
          adults={base.adults}
          insights={quotes?.priceInsights ?? insights}
          baggage={options.length ? undefined : quotes?.baggagePolicies}
          oneWay={base.tripType === 'one_way'}
          fallbackUrl={fallbackUrl}
          direction={split?.tickets[split.index].label}
          mock={base.provider === 'mock'}
          onClose={() => setFocused(null)}
        />
      )}
      <div className="total">
        {split ? '分開開票合計' : '全程參考總價'}
        <FarePrice
          standalone
          price={split ? split.total : finalOffer.price}
          currency={finalOffer.currency}
          adults={base.adults}
        />
      </div>
      {split && (
        <div className="ticket-tabs" role="group" aria-label="分段比價">
          {split.tickets.map(({ label, price, cabin }, i) => (
            <button key={label} aria-pressed={i === split.index} onClick={() => split.onSelect(i)}>
              <span>
                {label} · {cabin}
              </span>
              <FarePrice price={price} currency={finalOffer.currency} adults={base.adults} />
            </button>
          ))}
        </div>
      )}
      <div className="dk-modal-body">
        {loading ? (
          <div className="dk-dock-loading">
            <Loader2 size={15} className="spin" aria-hidden="true" />
            正在取得各訂票平台報價...
          </div>
        ) : error ? (
          <div className="dk-dock-error">
            <span>{error}</span>
            {fallbackUrl && (
              <a
                href={fallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="dk-dock-link"
              >
                前往 Google Flights 查看 <ExternalLink size={12} />
              </a>
            )}
          </div>
        ) : options.length > 0 ? (
          <ul className="vendors">
            {options.map((opt, i) => {
              const cheapest = lowestOptionPrice !== null && opt.price === lowestOptionPrice;
              const detailsOnly = opt.tickets || !opt.bookingUrl;
              const action = detailsOnly
                ? '方案與費用'
                : base.provider === 'mock'
                  ? '查看航線'
                  : '前往訂票';
              return (
                <li key={opt.bookWith + i}>
                  <button
                    className="vendor-name"
                    onClick={() => setFocused(i)}
                    title={opt.bookWith + ' 方案與費用'}
                  >
                    <span>
                      {opt.bookWith}
                      {opt.optionTitle && <small>{opt.optionTitle}</small>}
                    </span>
                    {opt.separateTickets && <small className="is-warn">分開開票</small>}
                    {cheapest && <small className="dk-badge">最低</small>}
                    <ChevronRight size={14} />
                  </button>
                  <button
                    className="dk-vendor-btn"
                    aria-label={
                      opt.bookWith + ' ' + formatPrice(opt.price, opt.currency) + ' ' + action
                    }
                    title={base.adults === 1 ? action : undefined}
                    onClick={() => (detailsOnly ? setFocused(i) : openBooking(opt, fallbackUrl))}
                  >
                    <FarePrice price={opt.price} currency={opt.currency} adults={base.adults} />
                    {detailsOnly ? <ChevronRight size={13} /> : <ExternalLink size={13} />}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="dk-dock-error">
            <span>訂票平台報價 N/A</span>
            {fallbackUrl && (
              <a
                href={fallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="dk-dock-link"
              >
                前往 Google Flights 檢視 <ExternalLink size={12} />
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
