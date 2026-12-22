import type { FormEvent } from 'react';
import { ArrowLeftRight, Calendar, Search, Users } from 'lucide-react';
import type { Airport, CabinClass, TripType } from '../types/flight';
import { AirportInput } from './AirportInput';

export interface SearchFormValues {
  origin: string;
  originLabel: string;
  destination: string;
  destinationLabel: string;
  outboundDate: string;
  returnDate: string;
  tripType: TripType;
  adults: number;
  cabinClass: CabinClass;
  currency: string;
}

interface SearchFormProps {
  values: SearchFormValues;
  loading: boolean;
  onChange: (patch: Partial<SearchFormValues>) => void;
  onSwap: () => void;
  onSubmit: () => void;
  onQuickRoute: (origin: string, originLabel: string, destination: string, destinationLabel: string) => void;
}

const QUICK_ROUTES = [
  { origin: 'TPE', originLabel: '台北 (TPE)', destination: 'NRT', destinationLabel: '東京 (NRT)', text: '台北 → 東京' },
  { origin: 'TPE', originLabel: '台北 (TPE)', destination: 'KIX', destinationLabel: '大阪 (KIX)', text: '台北 → 大阪' },
  { origin: 'TPE', originLabel: '台北 (TPE)', destination: 'ICN', destinationLabel: '首爾 (ICN)', text: '台北 → 首爾' },
  { origin: 'TPE', originLabel: '台北 (TPE)', destination: 'BKK', destinationLabel: '曼谷 (BKK)', text: '台北 → 曼谷' },
];

export function SearchForm({
  values,
  loading,
  onChange,
  onSwap,
  onSubmit,
  onQuickRoute,
}: SearchFormProps) {
  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  const handleAirportSelect = (field: 'origin' | 'destination', airport: Airport) => {
    if (field === 'origin') {
      onChange({
        origin: airport.code,
        originLabel: `${airport.cityZh} (${airport.code})`,
      });
    } else {
      onChange({
        destination: airport.code,
        destinationLabel: `${airport.cityZh} (${airport.code})`,
      });
    }
  };

  const handleOutboundChange = (nextDate: string) => {
    const patch: Partial<SearchFormValues> = { outboundDate: nextDate };
    if (values.tripType === 'round_trip' && values.returnDate < nextDate) {
      patch.returnDate = nextDate;
    }
    onChange(patch);
  };

  return (
    <form className="search-panel" onSubmit={handleFormSubmit}>
      <div className="search-toolbar">
        <div className="segmented-control" role="radiogroup" aria-label="行程類型">
          <button
            type="button"
            role="radio"
            aria-checked={values.tripType === 'round_trip'}
            className={`segment-btn ${values.tripType === 'round_trip' ? 'is-active' : ''}`}
            onClick={() => onChange({ tripType: 'round_trip' })}
          >
            來回
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={values.tripType === 'one_way'}
            className={`segment-btn ${values.tripType === 'one_way' ? 'is-active' : ''}`}
            onClick={() => onChange({ tripType: 'one_way' })}
          >
            單程
          </button>
        </div>

        <div className="search-meta-selects">
          <label className="inline-select">
            <Users size={14} aria-hidden="true" />
            <select
              aria-label="乘客人數"
              value={values.adults}
              onChange={(e) => onChange({ adults: Number(e.target.value) })}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                <option key={num} value={num}>
                  {num} 位成人
                </option>
              ))}
            </select>
          </label>

          <label className="inline-select">
            <select
              aria-label="艙等"
              value={values.cabinClass}
              onChange={(e) => onChange({ cabinClass: e.target.value as CabinClass })}
            >
              <option value="economy">經濟艙</option>
              <option value="premium_economy">豪華經濟艙</option>
              <option value="business">商務艙</option>
              <option value="first">頭等艙</option>
            </select>
          </label>

          <label className="inline-select">
            <select
              aria-label="幣別"
              value={values.currency}
              onChange={(e) => onChange({ currency: e.target.value })}
            >
              <option value="TWD">TWD</option>
              <option value="USD">USD</option>
              <option value="JPY">JPY</option>
              <option value="HKD">HKD</option>
              <option value="SGD">SGD</option>
              <option value="EUR">EUR</option>
            </select>
          </label>
        </div>
      </div>

      <div className="search-grid">
        <div className="route-pair">
          <AirportInput
            id="origin-airport"
            label="出發地"
            code={values.origin}
            displayLabel={values.originLabel}
            onSelect={(airport) => handleAirportSelect('origin', airport)}
          />
          <button
            type="button"
            className="swap-btn"
            onClick={onSwap}
            title="互換出發地與目的地"
            aria-label="互換出發地與目的地"
          >
            <ArrowLeftRight size={16} />
          </button>
          <AirportInput
            id="destination-airport"
            label="目的地"
            code={values.destination}
            displayLabel={values.destinationLabel}
            onSelect={(airport) => handleAirportSelect('destination', airport)}
          />
        </div>

        <div className="date-pair">
          <div className="date-field">
            <label className="field-label" htmlFor="outbound-date">
              出發日期
            </label>
            <div className="date-input-box">
              <Calendar size={15} className="date-icon" aria-hidden="true" />
              <input
                id="outbound-date"
                type="date"
                value={values.outboundDate}
                onChange={(e) => handleOutboundChange(e.target.value)}
                required
              />
            </div>
          </div>

          {values.tripType === 'round_trip' && (
            <div className="date-field">
              <label className="field-label" htmlFor="return-date">
                回程日期
              </label>
              <div className="date-input-box">
                <Calendar size={15} className="date-icon" aria-hidden="true" />
                <input
                  id="return-date"
                  type="date"
                  min={values.outboundDate}
                  value={values.returnDate}
                  onChange={(e) => onChange({ returnDate: e.target.value })}
                  required
                />
              </div>
            </div>
          )}
        </div>

        <button type="submit" className="search-submit-btn" disabled={loading}>
          <Search size={17} aria-hidden="true" />
          <span>{loading ? '查詢中...' : '搜尋機票'}</span>
        </button>
      </div>

      <div className="quick-routes">
        <span className="quick-routes-label">熱門航線</span>
        {QUICK_ROUTES.map((route) => (
          <button
            key={route.text}
            type="button"
            className="quick-chip"
            onClick={() =>
              onQuickRoute(route.origin, route.originLabel, route.destination, route.destinationLabel)
            }
          >
            {route.text}
          </button>
        ))}
      </div>
    </form>
  );
}
