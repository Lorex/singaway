import { useEffect, useState } from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { fetchSpecialBaggage } from '../api/client';
import type { FlightOffer, SpecialBaggage as Policy } from '../types/flight';
import { cabinOf } from '../utils/cabin';
import { policyKey, specialGroups } from '../utils/specialBaggage';

type Part = { index: number; query: Parameters<typeof fetchSpecialBaggage>[0] };
type Answer = Policy | null | 'error';

export function SpecialBaggage({ offer }: { offer: FlightOffer }) {
  const carriers = new Map<string, Part[]>();
  offer.segments.forEach((seg, index) => {
    const carrier = seg.flightNumber.replace(/\s/g, '').slice(0, 2).toUpperCase();
    const query = {
      carrier,
      origin: seg.originCode,
      destination: seg.destinationCode,
      cabin: cabinOf(seg.travelClass) ?? offer.baggageGuide?.cabin ?? 'economy',
    };
    const key = JSON.stringify([carrier, seg.airline, seg.operatedBy]);
    carriers.set(key, [...(carriers.get(key) ?? []), { index, query }]);
  });
  return Array.from(carriers, ([carrier, parts]) => (
    <CarrierPolicy
      key={carrier + JSON.stringify(parts)}
      airline={offer.segments[parts[0].index].airline}
      parts={parts}
      connecting={offer.segments.length > 1}
    />
  ));
}

function CarrierPolicy({ airline, parts, connecting }: {
  airline: string;
  parts: Part[];
  connecting: boolean;
}) {
  const [opened, setOpened] = useState(false);
  const [answers, setAnswers] = useState<Answer[]>();
  // The parent keys this component by the full set of routes and cabins.
  const [queries] = useState(() => parts.map((part) => part.query));
  useEffect(() => {
    if (!opened || answers) return;
    const request = new AbortController();
    Promise.all(queries.map((q) =>
      fetchSpecialBaggage(q, request.signal).catch(() => 'error' as const),
    )).then((data) => {
      if (!request.signal.aborted) setAnswers(data);
    });
    return () => request.abort();
  }, [opened, answers, queries]);

  const groups = new Map<string, { legs: number[]; answer?: Answer }>();
  parts.forEach(({ index }, i) => {
    const answer = answers?.[i];
    const key = !answers ? 'pending' : answer && answer !== 'error' ? policyKey(answer) : String(i);
    const group = groups.get(key) ?? { legs: [], answer };
    group.legs.push(index + 1);
    groups.set(key, group);
  });
  return Array.from(groups.values(), ({ legs, answer }) => (
    <details
      key={legs[0]}
      className="special-bags"
      onToggle={(e) => {
        if (e.currentTarget.open) {
          if (answer === 'error') setAnswers(undefined);
          setOpened(true);
        }
      }}
    >
      <summary>
        {connecting && <span className="leg-tag">第 {legs.join('、')} 段</span>}
        {airline} 特殊行李規定
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      {answer === undefined ? <p>讀取中…</p> :
        answer === 'error' ? <p>特殊行李規定讀取失敗，請重新展開。</p> :
        !answer?.rules.length ? <p>尚未收錄這家航空公司的特殊行李規定。</p> :
        specialGroups(answer.rules).map(({ label, rules }) => (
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
  ));
}
