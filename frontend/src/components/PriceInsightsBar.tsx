import { Database, Radio, TrendingDown, TrendingUp } from 'lucide-react';
import type { FlightSearchResponse } from '../types/flight';
import { formatPrice } from '../utils/format';

interface PriceInsightsBarProps {
  meta: FlightSearchResponse['meta'];
  priceInsights: FlightSearchResponse['priceInsights'];
  totalOffers: number;
  filteredCount: number;
}

const LEVEL_META = {
  low: { label: '目前偏低', className: 'level-low', Icon: TrendingDown },
  typical: { label: '合理區間', className: 'level-typical', Icon: Radio },
  high: { label: '目前偏高', className: 'level-high', Icon: TrendingUp },
} as const;

export function PriceInsightsBar({
  meta,
  priceInsights,
  totalOffers,
  filteredCount,
}: PriceInsightsBarProps) {
  const levelInfo = priceInsights?.priceLevel ? LEVEL_META[priceInsights.priceLevel] : null;
  const range = priceInsights?.typicalPriceRange;
  const lowest = priceInsights?.lowestPrice ?? null;

  let markerPercent = 50;
  if (range && lowest !== null) {
    const min = Math.min(range[0], lowest) * 0.92;
    const max = Math.max(range[1], lowest) * 1.08;
    markerPercent = max > min ? ((lowest - min) / (max - min)) * 100 : 50;
    markerPercent = Math.min(96, Math.max(4, markerPercent));
  }

  return (
    <div className="insights-strip">
      <div className="insights-main">
        <div className="insights-lowest">
          <span className="insights-caption">
            {meta.step === 'return' ? '回程組合最低價' : '目前最低票價'}
          </span>
          <strong className="insights-price tabular">
            {lowest !== null ? formatPrice(lowest, meta.currency) : '無資料'}
          </strong>
        </div>

        {levelInfo && (
          <span className={`level-badge ${levelInfo.className}`}>
            <levelInfo.Icon size={13} aria-hidden="true" />
            {levelInfo.label}
          </span>
        )}

        {range && (
          <div className="price-range-widget">
            <div className="price-range-labels tabular">
              <span>低於 {formatPrice(range[0], meta.currency)}</span>
              <span>高於 {formatPrice(range[1], meta.currency)}</span>
            </div>
            <div className="price-range-track">
              <div className="price-range-typical" />
              <div className="price-range-marker" style={{ left: `${markerPercent}%` }} />
            </div>
          </div>
        )}
      </div>

      <div className="insights-meta">
        <span className="insights-count tabular">
          顯示 {filteredCount} / {totalOffers} 筆航班
        </span>
        <span className={`source-badge ${meta.cached ? 'is-cached' : meta.provider === 'serpapi' ? 'is-live' : 'is-mock'}`}>
          <Database size={12} aria-hidden="true" />
          {meta.cached
            ? '快取命中 · 未消耗額度'
            : meta.provider === 'serpapi'
              ? 'SerpApi 即時查詢'
              : 'Mock 模擬資料'}
        </span>
      </div>
    </div>
  );
}
