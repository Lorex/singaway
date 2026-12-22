import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Compass,
  PlaneTakeoff,
  ShieldCheck,
} from 'lucide-react';
import { fetchProviderStatus, searchFlights } from './api/client';
import { FilterSidebar, type AirlineOption, type StopFilter } from './components/FilterSidebar';
import { FlightCard } from './components/FlightCard';
import { PriceInsightsBar } from './components/PriceInsightsBar';
import { SearchForm, type SearchFormValues } from './components/SearchForm';
import type {
  FlightOffer,
  FlightSearchRequest,
  FlightSearchResponse,
  ProviderId,
  ProviderStatusResponse,
  SortOption,
} from './types/flight';
import { addDaysToIso, extractTime, formatDuration, formatPrice } from './utils/format';

const INITIAL_FORM: SearchFormValues = {
  origin: 'TPE',
  originLabel: '台北 (TPE)',
  destination: 'NRT',
  destinationLabel: '東京 (NRT)',
  outboundDate: addDaysToIso(14),
  returnDate: addDaysToIso(19),
  tripType: 'round_trip',
  adults: 1,
  cabinClass: 'economy',
  currency: 'TWD',
};

export function App() {
  const [providerStatus, setProviderStatus] = useState<ProviderStatusResponse | null>(null);
  const [provider, setProvider] = useState<ProviderId>('mock');
  const [formValues, setFormValues] = useState<SearchFormValues>(INITIAL_FORM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<FlightSearchResponse | null>(null);
  const [lastRequest, setLastRequest] = useState<FlightSearchRequest | null>(null);
  const [outboundResultCache, setOutboundResultCache] = useState<FlightSearchResponse | null>(null);
  const [selectedOutbound, setSelectedOutbound] = useState<FlightOffer | null>(null);

  const [sortBy, setSortBy] = useState<SortOption>('price');
  const [stopFilter, setStopFilter] = useState<StopFilter>('all');
  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetchProviderStatus()
      .then((status) => {
        if (!active) return;
        setProviderStatus(status);
        setProvider(status.defaultProvider);
      })
      .catch(() => {
        if (!active) return;
        setProviderStatus(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const resetFilters = () => {
    setStopFilter('all');
    setSelectedAirlines([]);
    setMaxPrice(null);
  };

  const executeSearch = async (
    values: SearchFormValues,
    overrideProvider?: ProviderId,
    departureToken?: string,
  ) => {
    const activeProvider = overrideProvider ?? provider;
    const payload: FlightSearchRequest = {
      origin: values.origin,
      destination: values.destination,
      outboundDate: values.outboundDate,
      returnDate: values.tripType === 'round_trip' ? values.returnDate : undefined,
      tripType: values.tripType,
      adults: values.adults,
      cabinClass: values.cabinClass,
      currency: values.currency,
      provider: activeProvider,
      departureToken,
    };

    setLoading(true);
    setError(null);

    try {
      const response = await searchFlights(payload);
      setSearchResult(response);
      setLastRequest(payload);
      resetFilters();
      if (!departureToken) {
        setOutboundResultCache(response);
        setSelectedOutbound(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '查詢機票時發生錯誤');
    } finally {
      setLoading(false);
    }
  };

  const handleFormChange = (patch: Partial<SearchFormValues>) => {
    setFormValues((prev) => ({ ...prev, ...patch }));
  };

  const handleSwap = () => {
    setFormValues((prev) => ({
      ...prev,
      origin: prev.destination,
      originLabel: prev.destinationLabel,
      destination: prev.origin,
      destinationLabel: prev.originLabel,
    }));
  };

  const handleQuickRoute = (
    origin: string,
    originLabel: string,
    destination: string,
    destinationLabel: string,
  ) => {
    const nextValues = {
      ...formValues,
      origin,
      originLabel,
      destination,
      destinationLabel,
    };
    setFormValues(nextValues);
    void executeSearch(nextValues);
  };

  const handleSelectOutbound = (offer: FlightOffer) => {
    if (!offer.departureToken) return;
    setSelectedOutbound(offer);
    void executeSearch(formValues, provider, offer.departureToken);
  };

  const handleBackToOutbound = () => {
    if (outboundResultCache && lastRequest) {
      setSearchResult(outboundResultCache);
      setLastRequest({ ...lastRequest, departureToken: undefined });
      setSelectedOutbound(null);
      resetFilters();
    }
  };

  const offers = searchResult?.offers ?? [];

  const priceBounds = useMemo(() => {
    const prices = offers.map((o) => o.price).filter((p): p is number => p !== null);
    if (prices.length === 0) return null;
    return {
      min: Math.min(...prices),
      max: Math.max(...prices),
    };
  }, [offers]);

  const airlineOptions = useMemo<AirlineOption[]>(() => {
    const map = new Map<string, { lowestPrice: number | null; count: number }>();
    for (const offer of offers) {
      for (const airline of offer.airlines) {
        const prev = map.get(airline) ?? { lowestPrice: null, count: 0 };
        const nextLowest =
          offer.price === null
            ? prev.lowestPrice
            : prev.lowestPrice === null
              ? offer.price
              : Math.min(prev.lowestPrice, offer.price);
        map.set(airline, { lowestPrice: nextLowest, count: prev.count + 1 });
      }
    }
    return Array.from(map.entries())
      .map(([name, info]) => ({ name, ...info }))
      .sort((a, b) => (a.lowestPrice ?? Infinity) - (b.lowestPrice ?? Infinity));
  }, [offers]);

  const filteredAndSortedOffers = useMemo(() => {
    const filtered = offers.filter((offer) => {
      if (stopFilter === 'direct' && offer.stops !== 0) return false;
      if (stopFilter === 'one_stop' && offer.stops > 1) return false;
      if (
        selectedAirlines.length > 0 &&
        !offer.airlines.some((name) => selectedAirlines.includes(name))
      ) {
        return false;
      }
      if (maxPrice !== null && offer.price !== null && offer.price > maxPrice) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'best') {
        if (a.isBest !== b.isBest) return a.isBest ? -1 : 1;
        return (a.price ?? Infinity) - (b.price ?? Infinity);
      }
      if (sortBy === 'duration') {
        return a.totalDurationMinutes - b.totalDurationMinutes;
      }
      if (sortBy === 'departure') {
        const tA = a.segments[0]?.departureTime ?? '';
        const tB = b.segments[0]?.departureTime ?? '';
        return tA.localeCompare(tB);
      }
      return (a.price ?? Infinity) - (b.price ?? Infinity);
    });
  }, [offers, stopFilter, selectedAirlines, maxPrice, sortBy]);

  const hasActiveFilters =
    stopFilter !== 'all' || selectedAirlines.length > 0 || maxPrice !== null;

  const toggleAirline = (airline: string) => {
    setSelectedAirlines((prev) =>
      prev.includes(airline) ? prev.filter((item) => item !== airline) : [...prev, airline],
    );
  };

  const serpApiConfigured = providerStatus?.providers.serpapi.configured ?? false;

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <PlaneTakeoff size={19} />
          </div>
          <div>
            <div className="brand-title">
              高歌離席 <span>SINGAWAY</span>
            </div>
            <p className="brand-subtitle">即時機票查詢與跨平台票價比較</p>
          </div>
        </div>

        <div className="provider-switcher" role="group" aria-label="資料來源切換">
          <button
            type="button"
            className={`provider-pill ${provider === 'serpapi' ? 'is-active is-live' : ''}`}
            disabled={!serpApiConfigured}
            title={serpApiConfigured ? '使用 SerpApi 即時查詢 Google Flights' : '後端尚未設定 SERPAPI_KEY'}
            onClick={() => setProvider('serpapi')}
          >
            <span className="status-dot" />
            SerpApi 即時
          </button>
          <button
            type="button"
            className={`provider-pill ${provider === 'mock' ? 'is-active is-mock' : ''}`}
            onClick={() => setProvider('mock')}
          >
            <span className="status-dot" />
            Mock 模擬
          </button>
        </div>
      </header>

      <main className="main-container">
        <section className="hero-search-section">
          <div className="hero-headline">
            <h1>下一段啟程，先看清楚真實票價。</h1>
            <p>
              整合 Google Flights 與多家訂票平台報價，相同查詢條件自動快取{' '}
              {providerStatus ? Math.round(providerStatus.cache.ttlSeconds / 60) : 10} 分鐘保護額度。
            </p>
          </div>

          <SearchForm
            values={formValues}
            loading={loading}
            onChange={handleFormChange}
            onSwap={handleSwap}
            onSubmit={() => void executeSearch(formValues)}
            onQuickRoute={handleQuickRoute}
          />
        </section>

        {error && (
          <div className="error-banner" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <div className="error-content">
              <strong>查詢未完成</strong>
              <p>{error}</p>
            </div>
            {provider === 'serpapi' && (
              <button
                type="button"
                className="error-fallback-btn"
                onClick={() => {
                  setProvider('mock');
                  void executeSearch(formValues, 'mock');
                }}
              >
                改用 Mock 模擬預覽
              </button>
            )}
          </div>
        )}

        {searchResult && lastRequest && selectedOutbound && searchResult.meta.step === 'return' && (
          <div className="outbound-banner">
            <div className="outbound-banner-info">
              <span className="step-pill">步驟 2 / 2 · 選擇回程</span>
              <strong>
                已選去程：{selectedOutbound.airlines[0]}（
                {extractTime(selectedOutbound.segments[0]?.departureTime ?? '')} →{' '}
                {extractTime(
                  selectedOutbound.segments[selectedOutbound.segments.length - 1]?.arrivalTime ?? '',
                )}
                ，{formatDuration(selectedOutbound.totalDurationMinutes)}）
              </strong>
              <span className="outbound-banner-price tabular">
                {formatPrice(selectedOutbound.price, selectedOutbound.currency)}
              </span>
            </div>
            <button type="button" className="back-outbound-btn" onClick={handleBackToOutbound}>
              <ArrowLeft size={14} aria-hidden="true" />
              返回重選去程
            </button>
          </div>
        )}

        {loading && (
          <section className="loading-state" aria-live="polite">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="skeleton-card">
                <div className="skeleton-line short" />
                <div className="skeleton-line long" />
                <div className="skeleton-line medium" />
              </div>
            ))}
          </section>
        )}

        {!loading && searchResult && lastRequest && (
          <section className="results-section">
            <PriceInsightsBar
              meta={searchResult.meta}
              priceInsights={searchResult.priceInsights}
              totalOffers={offers.length}
              filteredCount={filteredAndSortedOffers.length}
            />

            {searchResult.meta.notice && (
              <div className="notice-line">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>{searchResult.meta.notice}</span>
              </div>
            )}

            {offers.length > 0 ? (
              <div className="results-layout">
                <FilterSidebar
                  currency={searchResult.meta.currency}
                  stopFilter={stopFilter}
                  onStopFilterChange={setStopFilter}
                  airlines={airlineOptions}
                  selectedAirlines={selectedAirlines}
                  onToggleAirline={toggleAirline}
                  priceBounds={priceBounds}
                  maxPrice={maxPrice}
                  onMaxPriceChange={setMaxPrice}
                  hasActiveFilters={hasActiveFilters}
                  onReset={resetFilters}
                />

                <div className="results-list-col">
                  <div className="sort-toolbar">
                    <span className="sort-label">排序方式</span>
                    <div className="sort-pills" role="tablist" aria-label="排序選項">
                      {(
                        [
                          { id: 'price', label: '最低票價' },
                          { id: 'duration', label: '最短飛時' },
                          { id: 'best', label: '推薦排序' },
                          { id: 'departure', label: '最早出發' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          role="tab"
                          aria-selected={sortBy === opt.id}
                          className={`sort-pill ${sortBy === opt.id ? 'is-active' : ''}`}
                          onClick={() => setSortBy(opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredAndSortedOffers.length > 0 ? (
                    <div className="flight-cards-stack">
                      {filteredAndSortedOffers.map((offer, idx) => (
                        <FlightCard
                          key={offer.id}
                          offer={offer}
                          index={idx}
                          searchRequest={lastRequest}
                          step={searchResult.meta.step}
                          onSelectOutbound={handleSelectOutbound}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="empty-state-box">
                      <p>目前篩選條件下沒有符合的航班。</p>
                      <button type="button" className="stub-secondary-btn" onClick={resetFilters}>
                        清除篩選條件
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="empty-state-box">
                <p>{searchResult.meta.notice ?? '查無航班，請調整搜尋條件後再試。'}</p>
              </div>
            )}
          </section>
        )}

        {!loading && !searchResult && !error && (
          <section className="welcome-empty-state">
            <Compass size={26} className="welcome-icon" aria-hidden="true" />
            <div>
              <h2>準備好查詢你的下一張機票</h2>
              <p>
                上方已自動載入{' '}
                {provider === 'serpapi' ? 'SerpApi 即時查詢模式' : 'Mock 模擬資料模式'}。開發與調整介面時可先切換至{' '}
                <strong>Mock 模擬</strong>，確認條件後再切回 <strong>SerpApi 即時</strong> 節省每月免費額度。
              </p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
