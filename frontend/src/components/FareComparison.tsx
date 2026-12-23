import { useModal } from './useModal';
import { FarePrice } from './FarePrice';
import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';
import type {
  BookingOption,
  BookingOptionsResponse,
  BookingTicket,
  PriceInsights,
} from '../types/flight';
import { isPoor, serviceText } from '../utils/flightServices';
import { comparisonBaggage, type BaggageGuides } from '../utils/baggage';
import { fareTerms } from '../utils/fareTerms';
import { formatPrice, submitPostBookingLink } from '../utils/format';

export function openBooking(ticket: BookingTicket, fallback: string | null) {
  const url = ticket.bookingUrl ?? fallback;
  if (!url) return;
  if (ticket.bookingUrl && ticket.postData) submitPostBookingLink(url, ticket.postData);
  else window.open(url, '_blank', 'noopener,noreferrer');
}

interface Props {
  options: BookingOption[];
  focused: number;
  adults: number;
  direction?: string;
  fallbackUrl: string | null;
  baggage?: BookingOptionsResponse['baggagePolicies'];
  guides?: BaggageGuides;
  insights?: PriceInsights | null;
  oneWay: boolean;
  legs: string[];
  mock: boolean;
  onClose: () => void;
}

interface FareColumn {
  ticket: BookingTicket;
  index: number;
  /** Which leg of the trip the ticket covers, when it isn't the whole trip. */
  leg?: number;
}

function ticketColumns(option: BookingOption, index: number): FareColumn[] {
  const { tickets } = option;
  if (!tickets) return [{ ticket: option, index }];
  return tickets.map((ticket, leg) => ({
    ticket: ticket ?? {
      bookWith: '未提供',
      currency: option.currency,
      price: null,
      baggagePrices: [],
      bookingUrl: null,
      postData: null,
      isAirline: false,
    },
    index,
    leg,
  }));
}

export function FareComparison({
  options,
  focused,
  adults,
  direction,
  fallbackUrl,
  baggage,
  guides,
  insights,
  oneWay,
  legs,
  mock,
  onClose,
}: Props) {
  const dialog = useModal();
  const scroller = useRef<HTMLDivElement>(null);
  const [navigation, setNavigation] = useState({ back: false, next: false });
  const columns = options.flatMap(ticketColumns);
  const currency = options[0]?.currency ?? 'TWD';
  const range = insights?.typicalPriceRange;
  const rows = columns.map(({ ticket, leg }) => {
    const terms = fareTerms(ticket);
    const side = leg === 1 && legs.length === 2 ? 'returning'
      : oneWay || leg !== undefined ? 'departing' : undefined;
    const own = side && leg !== undefined
      ? { [side]: guides?.multi ? guides.multi[leg] : guides?.[side] } : guides;
    const translated = (text: string) => text.split(' / ').map(serviceText).join(' / ');
    return {
      票價方案: ticket.optionTitle && serviceText(ticket.optionTitle),
      ...comparisonBaggage(terms, currency, baggage, side, own, ticket),
      選位規定: translated(terms.seat),
      選位費: terms.seatFee,
      改票: translated(terms.change),
      退票: translated(terms.refund),
      其他條件: translated(terms.other),
      銷售班號: ticket.marketedAs?.join(' / '),
      當地報價: ticket.localPrices
        ?.map((p) => p.currency + ' ' + p.price.toLocaleString('zh-TW'))
        .join(' · '),
      訂票電話: ticket.bookingPhone,
      預估電話服務費:
        ticket.estimatedPhoneServiceFee == null
          ? null
          : formatPrice(ticket.estimatedPhoneServiceFee, currency),
    };
  });
  const labels = Object.keys(rows[0] ?? {}) as (keyof (typeof rows)[number])[];
  useLayoutEffect(() => {
    const table = scroller.current!;
    const target = table.querySelector<HTMLElement>('[data-option="' + focused + '"]');
    if (target) table.scrollLeft = target.offsetLeft - table.querySelector('th')!.offsetWidth;
    const syncNavigation = () => {
      setNavigation({
        back: table.scrollLeft > 1,
        next: table.scrollLeft + table.clientWidth < table.scrollWidth - 1,
      });
    };
    const observer = new ResizeObserver(syncNavigation);
    observer.observe(table);
    table.addEventListener('scroll', syncNavigation);
    syncNavigation();
    return () => {
      observer.disconnect();
      table.removeEventListener('scroll', syncNavigation);
    };
  }, [focused]);

  function move(direction: number) {
    const table = scroller.current!;
    const column = table.querySelector('th[data-option]');
    table.scrollBy({ left: direction * (column?.clientWidth ?? 190) });
  }
  return (
    <dialog
      ref={dialog}
      className="fare-dialog"
      aria-labelledby="fare-heading"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section>
        <header>
          <div>
            <h2 id="fare-heading">{direction}方案與費用</h2>
            <p>
              {mock && '模擬資料 · '}
              {currency} · 票價未加計自選服務
            </p>
          </div>
          <div className="fare-nav">
            {(navigation.back || navigation.next) && (
              <>
                <button
                  disabled={!navigation.back}
                  onClick={() => move(-1)}
                  aria-label="上一個方案"
                >
                  <ChevronLeft size={19} />
                </button>
                <button disabled={!navigation.next} onClick={() => move(1)} aria-label="下一個方案">
                  <ChevronRight size={19} />
                </button>
              </>
            )}
          </div>
          <button className="icon" autoFocus onClick={onClose} aria-label="關閉方案與費用">
            <X size={18} />
          </button>
        </header>
        <div className="fare-scroll" ref={scroller} tabIndex={0} aria-label="各票價方案">
          <table>
            <thead>
              <tr>
                <th scope="col">訂票平台</th>
                {columns.map(({ ticket, index, leg }, i) => {
                  const direction = leg === undefined ? '' : legs[leg];
                  const split = options[index].tickets;
                  const fallback = split || ticket.bookingPhone ? null : fallbackUrl;
                  const logos = ticket.logos ?? [];
                  return (
                    <th
                      key={i}
                      scope="col"
                      data-option={index}
                      className={index === focused ? 'highlight' : ''}
                    >
                      <div
                        className="fare-seller"
                        title={ticket.isAirline ? '航空公司直售' : undefined}
                      >
                        {logos.map((logo) => (
                          <img
                            key={logo}
                            src={logo}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.hidden = true;
                            }}
                          />
                        ))}
                        {ticket.bookWith}
                      </div>
                      {(options[index].separateTickets || split) && (
                        <small>{direction ? direction + ' · ' : ''}分開開票</small>
                      )}
                      <button
                        disabled={!ticket.bookingUrl && !fallback}
                        onClick={() => openBooking(ticket, fallback)}
                        aria-label={
                          ticket.bookWith + ' ' + direction + (mock ? ' 查看航線' : ' 前往訂票')
                        }
                      >
                        <FarePrice
                          price={ticket.price}
                          currency={ticket.currency}
                          adults={adults}
                        />
                        {(ticket.bookingUrl || fallback) && <ExternalLink size={14} />}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {labels.map((label) => {
                if (!rows.some((row) => row[label] && row[label] !== '未提供')) return null;
                return (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {rows.map((row, i) => (
                      <td
                        key={i}
                        className={[
                          columns[i].index === focused && 'highlight',
                          /費|報價/.test(label) && 'amount',
                        ].filter(Boolean).join(' ')}
                      >
                        {row[label] && row[label] !== '未提供' ? (
                          <span className={isPoor(row[label]) ? 'is-poor' : undefined}>
                            {row[label]}
                          </span>
                        ) : (
                          <span className="no-data">未提供</span>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <footer>
          {range && (
            <span>
              常見票價 {formatPrice(range[0], currency)} – {formatPrice(range[1], currency)}
            </span>
          )}
          {insights?.lowestPrice != null && (
            <span>
              搜尋最低價 {formatPrice(insights.lowestPrice, currency)}
              {insights.priceLevel &&
                '（' + { low: '偏低', typical: '一般', high: '偏高' }[insights.priceLevel] + '）'}
            </span>
          )}
          <span>僅列出至少一個方案有提供資料的項目</span>
        </footer>
      </section>
    </dialog>
  );
}
