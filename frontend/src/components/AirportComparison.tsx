import { routeComparison, type compareAirports } from '../utils/airportComparison';
import { formatPrice } from '../utils/format';
import { FarePrice } from './FarePrice';

interface Props {
  value?: ReturnType<typeof compareAirports>;
  total: number | null;
  currency: string;
  adults: number;
}

export function AirportComparison({ value, total, currency, adults }: Props) {
  const routes = routeComparison(value ?? null);
  const merged = routes && total === routes.selected.price;
  const totalPrice = <FarePrice standalone price={total} currency={currency} adults={adults} />;
  const totalRow = <div className="total">全程參考總價{totalPrice}</div>;
  if (!routes) return totalRow;

  // Both bars use the same zero baseline and compare only the two route minima.
  const { selected, alternative, switchToSave, savingRoute, savings } = routes;
  const maximum = Math.max(selected.price, alternative.price);
  return (
    <>
      {!merged && totalRow}
      <div className="airport-totals" role="group" aria-label="兩張單程最低合計">
        {!merged && <span>兩張單程最低合計</span>}
        {[selected, alternative].map((route, index) => (
          <div key={index} className="route-fare">
            <div className="route-caption">
              <span className="route-name">
                {index === 0 && <b>{merged ? '已選' : '所選走法'}</b>}
                {route.name.split(/(?<=[、，])/).map((part, i) => <span key={i}>{part}</span>)}
              </span>
              {merged && index === 0 ? (
                <span className="route-total" role="group" aria-label="全程參考總價">{totalPrice}</span>
              ) : (
                <b>{merged && <small>最低 </small>}{formatPrice(route.price, currency)}</b>
              )}
            </div>
            <div className="route-bar" aria-hidden="true">
              <span style={{ width: (route.price / maximum) * 100 + '%' }} />
            </div>
          </div>
        ))}
        <p className="route-savings">
          <span>{switchToSave && '改'}{savingRoute}</span>
          <strong>省 {formatPrice(savings, currency)}</strong>
        </p>
      </div>
    </>
  );
}
