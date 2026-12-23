import { useCallback, useEffect, useState } from 'react';
import { useTip } from './useTip';
import { fetchQuotas } from '../api/client';
import { quotaLevel, type Quota } from '../utils/quota';

const minute = 60_000;

/** Remaining requests of the flight data providers, as one thin bar each. */
export function QuotaMeter() {
  const [quotas, setQuotas] = useState<Quota[]>([]);
  const refresh = useCallback(() => {
    fetchQuotas()
      .then(setQuotas)
      .catch(() => {});
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, minute);
    return () => clearInterval(timer);
  }, [refresh]);
  const { anchor, open, tip, description } = useTip<HTMLButtonElement, HTMLElement>(!!quotas.length);
  if (!quotas.length) return null;
  return (
    <div className="quota">
      <button
        type="button"
        aria-label="API 剩餘額度"
        ref={anchor}
        aria-expanded={open}
        aria-describedby={description}
        onPointerEnter={refresh}
        onFocus={refresh}
      >
        {quotas.map((q) => (
          <Bar key={q.id} quota={q} />
        ))}
      </button>
      {open && <section {...tip} className="popover quota-details">
        <h2>API 剩餘額度</h2>
        {quotas.map((q) => (
          <div key={q.id}>
            <span>{q.label}</span>
            <span>
              {q.remaining === undefined ? (
                '暫時無法取得'
              ) : (
                <>
                  <b>{q.remaining.toLocaleString()}</b> / {q.total?.toLocaleString()} 次
                </>
              )}
            </span>
            <Bar quota={q} />
            {q.renews && <small>{q.renews.replace(/-/g, '/')} 重新計算</small>}
          </div>
        ))}
      </section>}
    </div>
  );
}

function Bar({ quota }: { quota: Quota }) {
  const { percent, low } = quotaLevel(quota);
  return (
    <i className={low ? 'quota-bar low' : 'quota-bar'} aria-hidden="true">
      <i style={{ width: percent + '%' }} />
    </i>
  );
}
