import { routeComparison, type compareAirports } from '../utils/airportComparison';
import { formatPrice } from '../utils/format';
import { FarePrice } from './FarePrice';

interface Props {
  value?: ReturnType<typeof compareAirports>;
  total: number | null;
  currency: string;
  adults: number;
}

function RouteName({ name }: { name: string }) {
  return (
    <span className="route-name">
      {name.split(/(?<=[、，])/).map((part, i) => <span key={i}>{part}</span>)}
    </span>
  );
}

/** Reads like a bill: the total, the other route, then the difference. */
export function AirportComparison({ value, total, currency, adults }: Props) {
  const routes = routeComparison(value ?? null, total);
  const maximum = routes ? Math.max(routes.selected.price, routes.alternative.price) : 0;
  // Both bars start from zero.
  const bar = (price: number) => (
    <div className="route-bar" aria-hidden="true">
      <span style={{ width: (price / maximum) * 100 + '%' }} />
    </div>
  );
  return (
    <div className="fare-bill">
      <div className="route-fare">
        <div className="fare-line">
          <b>全程參考總價</b>
          <FarePrice standalone price={total} currency={currency} adults={adults} />
        </div>
        {routes && <RouteName name={routes.selected.name} />}
        {routes && bar(routes.selected.price)}
      </div>
      {routes && (
        <>
          <div className="route-fare other">
            <div className="fare-line">
              <RouteName name={routes.alternative.name} />
              <strong>{formatPrice(routes.alternative.price, currency)}</strong>
            </div>
            {bar(routes.alternative.price)}
          </div>
          <div className={routes.dearer ? 'fare-line fare-gap dearer' : 'fare-line fare-gap'}>
            <RouteName name={routes.against} />
            <strong>{routes.dearer ? '貴' : '省'} {formatPrice(routes.gap, currency)}</strong>
          </div>
        </>
      )}
    </div>
  );
}
