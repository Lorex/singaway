import { useEffect, useState } from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { fetchSpecialBaggage } from '../api/client';
import type { CabinClass, FlightSegment, SpecialBaggage as Policy } from '../types/flight';
import { specialGroups } from '../utils/specialBaggage';

/** Infant, sports, overweight and similar rules. Loaded only when opened. */
export function SpecialBaggage({
  segment,
  leg,
  cabin,
}: {
  segment: FlightSegment;
  /** Its number, when the journey has several flights. */
  leg?: number;
  cabin: CabinClass;
}) {
  const [open, setOpen] = useState(false);
  const [policy, setPolicy] = useState<Policy | null>();
  const [error, setError] = useState(false);
  const carrier = segment.flightNumber.replace(/\s/g, '').slice(0, 2).toUpperCase();
  const { originCode: origin, destinationCode: destination } = segment;
  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    setPolicy(undefined);
    setError(false);
    fetchSpecialBaggage({ carrier, origin, destination, cabin }, request.signal)
      .then(setPolicy)
      .catch(() => {
        if (!request.signal.aborted) setError(true);
      });
    return () => request.abort();
  }, [open, carrier, origin, destination, cabin]);
  const status = error
    ? '特殊行李規定讀取失敗，請稍後再試。'
    : policy === undefined
      ? '讀取中…'
      : !policy?.rules.length && '尚未收錄這家航空公司的特殊行李規定。';
  return (
    <details className="special-bags" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {leg && <span className="leg-tag">第 {leg} 段</span>}
        {segment.airline} 特殊行李規定
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
      {open && status && <p>{status}</p>}
      {open &&
        policy &&
        specialGroups(policy.rules).map(({ label, rules }) => (
          <section key={label}>
            <h4>{label}</h4>
            {rules.map((rule, i) => (
              <p key={i}>
                <b>{rule.title}</b> {rule.text}
                {rule.families && <small>適用 {rule.families.join('、')}</small>}
                {rule.fee && <small>費用 {rule.fee}</small>}
                {rule.effectiveFrom && <small>{rule.effectiveFrom} 起適用</small>}{' '}
                <a href={rule.source} target="_blank" rel="noreferrer">
                  來源
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              </p>
            ))}
          </section>
        ))}
    </details>
  );
}
