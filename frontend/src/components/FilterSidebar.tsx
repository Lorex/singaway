import { RotateCcw } from 'lucide-react';
import { formatPrice } from '../utils/format';

export type StopFilter = 'all' | 'direct' | 'one_stop';

export interface AirlineOption {
  name: string;
  lowestPrice: number | null;
  count: number;
}

interface FilterSidebarProps {
  currency: string;
  stopFilter: StopFilter;
  onStopFilterChange: (next: StopFilter) => void;
  airlines: AirlineOption[];
  selectedAirlines: string[];
  onToggleAirline: (airline: string) => void;
  priceBounds: { min: number; max: number } | null;
  maxPrice: number | null;
  onMaxPriceChange: (value: number) => void;
  hasActiveFilters: boolean;
  onReset: () => void;
}

export function FilterSidebar({
  currency,
  stopFilter,
  onStopFilterChange,
  airlines,
  selectedAirlines,
  onToggleAirline,
  priceBounds,
  maxPrice,
  onMaxPriceChange,
  hasActiveFilters,
  onReset,
}: FilterSidebarProps) {
  return (
    <aside className="filter-sidebar" aria-label="航班篩選條件">
      <div className="filter-header">
        <h2>篩選條件</h2>
        {hasActiveFilters && (
          <button type="button" className="filter-reset-btn" onClick={onReset}>
            <RotateCcw size={13} aria-hidden="true" />
            重設
          </button>
        )}
      </div>

      <section className="filter-group">
        <h3>轉機次數</h3>
        <div className="stop-options">
          {(
            [
              { id: 'all', label: '全部航班' },
              { id: 'direct', label: '僅限直飛' },
              { id: 'one_stop', label: '最多 1 次轉機' },
            ] as const
          ).map((item) => (
            <label key={item.id} className="filter-radio">
              <input
                type="radio"
                name="stop-filter"
                checked={stopFilter === item.id}
                onChange={() => onStopFilterChange(item.id)}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </section>

      {priceBounds && priceBounds.max > priceBounds.min && (
        <section className="filter-group">
          <div className="filter-group-head">
            <h3>價格上限</h3>
            <span className="filter-price-value tabular">
              {formatPrice(maxPrice ?? priceBounds.max, currency)}
            </span>
          </div>
          <input
            type="range"
            className="price-slider"
            min={priceBounds.min}
            max={priceBounds.max}
            step={currency === 'TWD' || currency === 'JPY' ? 100 : 5}
            value={maxPrice ?? priceBounds.max}
            onChange={(e) => onMaxPriceChange(Number(e.target.value))}
          />
          <div className="price-slider-bounds tabular">
            <span>{formatPrice(priceBounds.min, currency)}</span>
            <span>{formatPrice(priceBounds.max, currency)}</span>
          </div>
        </section>
      )}

      {airlines.length > 0 && (
        <section className="filter-group">
          <h3>航空公司</h3>
          <div className="airline-checklist">
            {airlines.map((airline) => {
              const checked = selectedAirlines.includes(airline.name);
              return (
                <label key={airline.name} className="filter-checkbox">
                  <div className="checkbox-left">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleAirline(airline.name)}
                    />
                    <span className="airline-filter-name">{airline.name}</span>
                  </div>
                  <span className="airline-filter-price tabular">
                    {airline.lowestPrice !== null
                      ? formatPrice(airline.lowestPrice, currency)
                      : `${airline.count} 班`}
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      )}
    </aside>
  );
}
