import { bookingDisplay } from '../utils/bookingDisplay';
import { serviceText } from '../utils/flightServices';
import { FarePrice } from './FarePrice';
import { useState } from 'react';
import { AirportComparison } from './AirportComparison';
import type { compareAirports } from '../utils/airportComparison';
import { ExternalLink, Loader2, Columns2 } from 'lucide-react';
import { legNames } from '../utils/baggage';
import type { BookingOption, FlightOffer, FlightSearchRequest, PriceInsights } from '../types/flight';
import { useBookingQuotes, useWholeTrip } from './BookingQuotes';
import { FareComparison, openBooking } from './FareComparison';
import { formatPrice, getAirlineInitials } from '../utils/format';

interface Props {
  base: FlightSearchRequest;
  finalOffer: FlightOffer;
  flights: FlightOffer[];
  insights?: PriceInsights | null;
  split?: {
    index: number;
    total: number | null;
    tickets: { label: string; cabin: string }[];
    onSelect: (index: number) => void;
    comparison: ReturnType<typeof compareAirports>;
  };
}

function SellerLogo({ option }: { option: BookingOption }) {
  const [failed, setFailed] = useState(false);
  const url = option.logos?.[0];
  return url && !failed ? (
    <img className="vendor-logo" src={url} alt="" onError={() => setFailed(true)} />
  ) : (
    <span className="vendor-logo" aria-hidden="true">{getAirlineInitials(option.bookWith)}</span>
  );
}

function BookingList({ options, minimum, direction, adults, mock, onCompare }: {
  options: BookingOption[];
  minimum: number;
  direction?: string;
  adults: number;
  mock: boolean;
  onCompare: (index: number) => void;
}) {
  const action = mock ? '查看航線' : '前往訂票';
  return (
    <ul className="vendors" aria-label={(direction ?? '') + '訂票平台'}>
      {options.map((opt, i) => {
        const cheapest = minimum === opt.price;
        const official = opt.isAirline && opt.bookWith !== '航空公司官網';
        const detailsOnly = !!opt.tickets || !opt.bookingUrl;
        const label = [
          opt.bookWith, official && '官網', opt.optionTitle && serviceText(opt.optionTitle),
          cheapest && '最低', formatPrice(opt.price, opt.currency),
        ].filter(Boolean).join(' ');
        return (
          <li key={opt.bookWith + i}>
            <button
              type="button"
              className="dk-vendor-btn"
              aria-label={label + ' ' + (detailsOnly ? '方案與費用' : action)}
              aria-haspopup={detailsOnly ? 'dialog' : undefined}
              title={detailsOnly ? '方案與費用' : action}
              onClick={() => detailsOnly ? onCompare(i) : openBooking(opt, null)}
            >
              <SellerLogo option={opt} />
              <span className="vendor-name">
                <span>{opt.bookWith}</span>
                {official && <small className="official">官網</small>}
                {cheapest && <small className="dk-badge">最低</small>}
                {opt.optionTitle && <small className="vendor-plan">{serviceText(opt.optionTitle)}</small>}
                {opt.separateTickets && <small className="is-warn">分開開票</small>}
              </span>
              <span className="vendor-price">
                <FarePrice price={opt.price} currency={opt.currency} adults={adults} />
                {detailsOnly ? <Columns2 size={15} /> : <ExternalLink size={14} />}
              </span>
            </button>
            {opt.tickets && (
              <div className="ticket-links">
                {opt.tickets.map((ticket, leg) => ticket?.bookingUrl && (
                  <button key={leg} type="button" onClick={() => openBooking(ticket, null)}>
                    {opt.tickets?.length === 2 ? (leg ? '回程' : '去程') : '第 ' + (leg + 1) + ' 段'}
                    {' '}{ticket.bookWith} <ExternalLink size={14} />
                  </button>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function TicketTabs({ separate }: { separate: NonNullable<Props['split']> }) {
  return (
    <div className="ticket-tabs" role="tablist" aria-label="訂票航段">
      {separate.tickets.map(({ label, cabin }, i) => (
        <button
          type="button"
          key={label}
          id={'ticket-' + i}
          role="tab"
          aria-selected={i === separate.index}
          aria-controls="ticket-options"
          tabIndex={i === separate.index ? 0 : -1}
          onClick={() => separate.onSelect(i)}
          onKeyDown={(event) => {
            const target = { ArrowLeft: 1 - i, ArrowRight: 1 - i, Home: 0, End: 1 }[event.key];
            if (target === undefined) return;
            event.preventDefault();
            document.getElementById('ticket-' + target)?.focus();
            separate.onSelect(target);
          }}
        >
          {label}<span>{cabin}</span>
        </button>
      ))}
    </div>
  );
}

export function ItineraryComparePanel({ base, finalOffer, flights, insights, split }: Props) {
  const found = useWholeTrip();
  const whole = found && found !== 'pending' ? found : undefined;
  // Without a quote of the whole trip each leg has its own platforms.
  const separate = split && !found ? split : undefined;
  const direction = separate?.tickets[separate.index].label;
  const tripType = whole?.request.tripType ?? base.tripType;
  // The whole trip was searched one way at a time, so its legs keep those names.
  const labels = whole && split ? split.tickets.map(({ label }) => label) : undefined;
  const total = whole?.price ?? (split ? split.total : finalOffer.price);
  const { loading, error, quotes, guides } = useBookingQuotes(finalOffer);
  const [focused, setFocused] = useState<number | null>(null);
  const { options, minimum } = bookingDisplay(
    quotes?.options ?? [], (separate ? [finalOffer] : flights).flatMap((f) => f.segments), !!whole,
  );
  const route = (separate ? [finalOffer] : flights)
    .map((flight) => [flight.segments[0]?.originCode, flight.segments.at(-1)?.destinationCode]
      .filter(Boolean).join(' → '))
    .filter(Boolean).join('、');
  const fetched = quotes?.meta.fetchedAt ? new Date(quotes.meta.fetchedAt) : null;
  const fallbackUrl = quotes?.meta.googleFlightsUrl ?? finalOffer.bookingUrl;

  return (
    <>
      <section className="sidebar-panel compare" aria-label="票價比較" tabIndex={-1} aria-live="polite">
        <header className="panel-heading">
          <h2>票價比較</h2>
          <small>{finalOffer.currency} · {base.adults} 人</small>
        </header>
        {split && found === 'pending' && (
          <p className="panel-caption">正在確認全程報價…</p>
        )}
        <AirportComparison
          value={split?.comparison}
          total={total}
          currency={finalOffer.currency}
          adults={base.adults}
        />
      </section>
      <section className="sidebar-panel booking" aria-label="訂票平台">
        <header className="panel-heading">
          <h2>訂票平台</h2>
          {!loading && !error && (
            <button className="text-action" aria-haspopup="dialog" onClick={() => setFocused(-1)}>
              <Columns2 size={14} />
              方案與費用
            </button>
          )}
        </header>
        {focused !== null && (
          <FareComparison
            options={
              options.length
                ? options
                : [
                    {
                      bookWith: finalOffer.airlines.join(' / ') || '未提供',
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
            insights={quotes?.priceInsights ?? (whole ? undefined : insights)}
            baggage={options.length ? undefined : quotes?.baggagePolicies}
            guides={guides}
            oneWay={tripType === 'one_way'}
            legs={labels ?? legNames(tripType, base.legs?.length ?? 2)}
            fallbackUrl={fallbackUrl}
            direction={direction}
            route={route}
            mock={base.provider === 'mock'}
            onClose={() => setFocused(null)}
          />
        )}
        {separate && <TicketTabs separate={separate} />}
        <div
          id="ticket-options"
          role={separate ? 'tabpanel' : undefined}
          aria-labelledby={separate ? 'ticket-' + separate.index : undefined}
          aria-busy={loading}
        >
          {loading ? (
            <div className="dk-dock-loading" role="status">
              <Loader2 size={15} className="spin" aria-hidden="true" />
              正在查詢各平台票價…
            </div>
          ) : error || !options.length ? (
            <div className="dk-dock-error" role={error ? 'alert' : 'status'}>
              <span>{error || '訂票平台未提供報價'}</span>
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
          ) : (
            <>
              <p className="panel-caption platform-context">
                <b>{route}</b>
                <span>{direction ?? '全程'} · {base.adults} 人報價</span>
                {fetched && Number.isFinite(fetched.getTime()) && (
                  <time dateTime={fetched.toISOString()}>
                    {fetched.toLocaleString('zh-TW', {
                      month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
                    })} {quotes?.meta.cached ? '快取' : '查詢'}
                  </time>
                )}
              </p>
              <BookingList
                key={direction}
                options={options}
                minimum={minimum}
                direction={direction}
                adults={base.adults}
                mock={base.provider === 'mock'}
                onCompare={setFocused}
              />
            </>
          )}
        </div>
      </section>
    </>
  );
}
