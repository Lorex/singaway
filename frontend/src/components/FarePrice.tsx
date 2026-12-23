import { useEffect, useRef, useState } from 'react';
import { formatPrice } from '../utils/format';
import { averageFare } from '../utils/flightPlan';

interface Props {
  price: number | null;
  currency: string;
  adults: number;
  standalone?: boolean;
}

export function fareFormula({ price, currency, adults }: Props) {
  const average = averageFare(price, adults);
  if (average === null) return '';
  const operator = Number.isInteger(average) && Number.isInteger(price) ? '=' : '≈';
  return `${formatPrice(price, currency)} ÷ ${adults} 人 ${operator} ${formatPrice(average, currency)}／人`;
}

export function FarePrice(props: Props) {
  const { price, currency, standalone } = props;
  const formula = fareFormula(props);
  const target = useRef<HTMLElement>(null);
  const [position, setPosition] = useState<{ top: number; right: number }>();
  useEffect(() => {
    const amount = target.current;
    if (!amount || !formula) return;
    const trigger = amount.closest('button') ?? amount;
    const show = () => {
      const r = amount.getBoundingClientRect();
      setPosition({
        top: r.top > 50 ? r.top - 41 : r.bottom + 6,
        right: Math.max(8, Math.min(window.innerWidth - r.right, window.innerWidth - 278)),
      });
    };
    const hide = () => setPosition(undefined);
    const focus = () => {
      if (trigger.matches(':focus-visible')) show();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    trigger.addEventListener('mouseenter', show);
    trigger.addEventListener('mouseleave', hide);
    trigger.addEventListener('focus', focus);
    trigger.addEventListener('blur', hide);
    trigger.addEventListener('keydown', escape);
    window.addEventListener('scroll', hide, true);
    return () => {
      trigger.removeEventListener('mouseenter', show);
      trigger.removeEventListener('mouseleave', hide);
      trigger.removeEventListener('focus', focus);
      trigger.removeEventListener('blur', hide);
      trigger.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', hide, true);
    };
  }, [formula]);

  return (
    <>
      <strong
        ref={target}
        tabIndex={standalone && formula ? 0 : undefined}
        aria-label={formula || undefined}
      >
        {formatPrice(price, currency)}
      </strong>
      {formula && position && (
        <span className="fare-tooltip" role="tooltip" style={position}>
          {formula}
        </span>
      )}
    </>
  );
}
