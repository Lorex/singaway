import { HoverInfo } from './HoverInfo';
import { BaggageInfo } from './BaggageInfo';
import { cabins } from '../utils/cabin';
import { FarePrice } from './FarePrice';
import { useState, type ReactNode } from 'react';
import {
  ChevronRight,
  ExternalLink,
  Loader2,
  Columns2,
  CircleX,
  Luggage,
  BaggageClaim,
} from 'lucide-react';
import { allowanceDiffers, vendorBaggage } from '../utils/baggage';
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
    /** The same journey bought as one ticket. */
    oneTicket?: ReactNode;
  };
}

function BagValue({ value, changed }: { value: string; changed: boolean }) {
  if (value === '無' || value === '另購') {
    return (
      <span className="no-bag">
        <CircleX size={13} aria-hidden="true" />
        {value === '另購' ? '需加購' : value}
      </span>
    );
  }
  if (value === 'N/A') return <span className="bag-unknown">未提供</span>;
  return <span className={changed ? 'bag-difference' : undefined}>{value}</span>;
}

function VendorBags({
  legs,
  direction,
}: {
  legs: ReturnType<typeof vendorBaggage>;
  direction?: string;
}) {
  const separate = legs.length > 1;
  const reference = legs.some((leg) => leg.reference);
  const handDiff = allowanceDiffers(legs.map((leg) => leg.hand));
  const holdDiff = allowanceDiffers(legs.map((leg) => leg.hold));
  return (
    <div className={'vendor-bags' + (separate ? ' by-leg' : '')}>
      {separate && (
        <div className="bag-columns" aria-hidden="true">
          <span>{reference ? '行李參考' : '航段'}</span>
          <span>
            <Luggage size={14} />
            手提
          </span>
          <span>
            <BaggageClaim size={14} />
            託運
          </span>
        </div>
      )}
      {legs.map(({ hand, hold, label, details }) => {
        return (
          <HoverInfo
            key={label}
            className="vendor-leg"
            tipClassName="route-baggage-tip"
            label={(direction || label) + '行李，手提 ' + hand + '，託運 ' + hold}
            content={details.map(({ label: part, carry, checked, guide }) => (
              <BaggageInfo
                key={part}
                title={[
                  direction || part,
                  guide?.flightNumbers?.join(' / '),
                  guide && cabins[guide.cabin],
                ]
                  .filter(Boolean)
                  .join(' ')}
                carry={carry}
                checked={checked}
                guide={guide}
              />
            ))}
          >
            <strong>{direction || label}</strong>
            <span>
              {!separate && <Luggage size={14} aria-hidden="true" />}
              <BagValue value={hand} changed={handDiff} />
            </span>
            <span>
              {!separate && <BaggageClaim size={14} aria-hidden="true" />}
              <BagValue value={hold} changed={holdDiff} />
            </span>
            {!separate && reference && <small>參考</small>}
          </HoverInfo>
        );
      })}
    </div>
  );
}

export function ItineraryComparePanel({ base, finalOffer, insights, split }: Props) {
  const { loading, error, quotes, guides } = useBookingQuotes(finalOffer);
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
          guides={guides}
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
      {split?.oneTicket}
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
                  <VendorBags
                    legs={vendorBaggage(opt, base.tripType, guides)}
                    direction={split?.tickets[split.index].label}
                  />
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
