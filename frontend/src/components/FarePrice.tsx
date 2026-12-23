import { useTip } from './useTip';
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
  const { open, anchor, tip, description } = useTip<HTMLElement, HTMLSpanElement>(!!formula);

  return (
    <>
      <strong
        ref={anchor}
        aria-describedby={description}
        tabIndex={standalone && formula ? 0 : undefined}
        aria-label={formula || undefined}
      >
        {formatPrice(price, currency)}
      </strong>
      {open && (
        <span {...tip} className="popover fare-tooltip">
          {formula}
        </span>
      )}
    </>
  );
}
