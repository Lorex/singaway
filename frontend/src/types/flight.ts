export type TripType = 'one_way' | 'round_trip';
export type CabinClass = 'economy' | 'premium_economy' | 'business' | 'first';
export type ProviderId = 'serpapi' | 'mock';
export type SortOption = 'price' | 'duration' | 'best' | 'departure';

export interface Airport {
  code: string;
  cityZh: string;
  cityEn: string;
  nameZh: string;
  nameEn: string;
  countryZh: string;
}

export interface ProviderStatusResponse {
  defaultProvider: ProviderId;
  providers: {
    serpapi: { configured: boolean; label: string };
    mock: { configured: boolean; label: string };
  };
  cache: {
    size: number;
    hits: number;
    misses: number;
    ttlSeconds: number;
  };
}

export interface FlightSearchRequest {
  origin: string;
  destination: string;
  outboundDate: string;
  returnDate?: string;
  tripType: TripType;
  adults: number;
  cabinClass: CabinClass;
  currency: string;
  provider: ProviderId;
  departureToken?: string;
}

export interface FlightSegment {
  airline: string;
  airlineLogo?: string;
  flightNumber: string;
  airplane?: string;
  travelClass?: string;
  originCode: string;
  originName: string;
  departureTime: string;
  destinationCode: string;
  destinationName: string;
  arrivalTime: string;
  durationMinutes: number;
  legroom?: string;
  extensions: string[];
}

export interface Layover {
  airportCode: string;
  airportName: string;
  durationMinutes: number;
  overnight: boolean;
}

export interface CarbonEmissions {
  thisFlightKg: number;
  typicalKg: number;
  differencePercent: number;
}

export interface FlightOffer {
  id: string;
  provider: ProviderId;
  isBest: boolean;
  price: number | null;
  currency: string;
  totalDurationMinutes: number;
  stops: number;
  airlines: string[];
  airlineLogo: string | null;
  segments: FlightSegment[];
  layovers: Layover[];
  carbonEmissions: CarbonEmissions | null;
  extensions: string[];
  departureToken: string | null;
  bookingToken: string | null;
  bookingUrl: string | null;
}

export interface PriceInsights {
  lowestPrice: number | null;
  priceLevel: 'low' | 'typical' | 'high' | null;
  typicalPriceRange: [number, number] | null;
}

export interface FlightSearchResponse {
  meta: {
    provider: ProviderId;
    cached: boolean;
    fetchedAt: string;
    currency: string;
    tripType: TripType;
    step: 'outbound' | 'return';
    googleFlightsUrl: string | null;
    notice?: string;
  };
  priceInsights: PriceInsights | null;
  offers: FlightOffer[];
}

export interface BookingOption {
  bookWith: string;
  isAirline: boolean;
  price: number | null;
  currency: string;
  baggagePrices: string[];
  separateTickets: boolean;
  bookingUrl: string | null;
  postData: string | null;
}

export interface BookingOptionsResponse {
  meta: {
    provider: ProviderId;
    cached: boolean;
    fetchedAt: string;
    currency: string;
    googleFlightsUrl: string | null;
  };
  options: BookingOption[];
}
