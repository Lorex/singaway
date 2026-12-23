import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { searchFlights } from '../api/client';
import type { ProviderId } from '../types/flight';
import { planSearch } from '../utils/flightPlan';
import { formatPrice } from '../utils/format';
import type { SearchFormValues } from './SearchForm';

/** What the journey of two separate tickets costs at least as one ticket. */
export function OneTicketFare({
  values,
  provider,
  separate,
  onOpen,
}: {
  values: SearchFormValues;
  provider: ProviderId;
  /** The total of the separate tickets. */
  separate: number | null;
  onOpen: () => void;
}) {
  // The same request as the first leg after onOpen, which then comes from the cache.
  const key = JSON.stringify({ ...planSearch(values, provider).requests[0], legIndex: 0 });
  const [answer, setAnswer] = useState<{ key: string; price?: number | null; error?: boolean }>();
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      searchFlights(JSON.parse(key))
        .then(({ offers }) => {
          const prices = offers.flatMap((o) => o.price ?? []);
          if (current) setAnswer({ key, price: prices.length ? Math.min(...prices) : null });
        })
        .catch(() => current && setAnswer({ key, error: true }));
    }, 150);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key]);
  const known = answer?.key === key ? answer : undefined;
  const { price } = known ?? {};
  const saved = price && separate !== null ? separate - price : 0;
  return (
    <p className={saved > 0 ? 'one-ticket cheaper' : 'one-ticket'} role="status">
      {!known ? (
        <>
          <LoaderCircle className="spin" size={14} aria-hidden="true" /> 正在比較同一張票的價格
        </>
      ) : known.error ? (
        '同一張票的價格查詢失敗'
      ) : !price ? (
        '這兩段沒有同一張票的報價'
      ) : (
        <>
          <span>
            同一張票最低 <b>{formatPrice(price, values.currency)}</b>
            {saved > 0 && `，省 ${formatPrice(saved, values.currency)}`}
            {saved < 0 && `，貴 ${formatPrice(-saved, values.currency)}`}
            {saved === 0 && separate !== null && '，價格相同'}
          </span>
          <button type="button" className="text-action" onClick={onOpen}>
            看航班
          </button>
        </>
      )}
    </p>
  );
}
