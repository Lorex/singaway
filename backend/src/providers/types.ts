export type TripType = 'one_way' | 'round_trip' | 'multi_city';
export type CabinClass = 'economy' | 'premium_economy' | 'business' | 'first';
export type ProviderId = 'serpapi' | 'mock';

export interface MultiCityLeg {
  origin: string;
  destination: string;
  date: string;
}

export interface FlightSearchParams {
  origin: string;
  destination: string;
  outboundDate: string;
  returnDate?: string;
  tripType: TripType;
  legs?: MultiCityLeg[];
  legIndex?: number;
  adults: number;
  cabinClass: CabinClass;
  currency: string;
  provider: ProviderId;
  departureToken?: string;
}

export interface PinnedSegment {
  flight_number: string;
  departure_id: string;
  arrival_id: string;
  date: string;
}

export interface BookingOptionsParams {
  bookingToken?: string;
  selectedFlights?: { outbound: PinnedSegment[]; return?: PinnedSegment[] };
  origin: string;
  destination: string;
  outboundDate: string;
  returnDate?: string;
  tripType: TripType;
  legs?: MultiCityLeg[];
  adults: number;
  cabinClass: CabinClass;
  currency: string;
  provider: ProviderId;
}

export interface FlightSegment {
  airline: string;
  airlineLogo?: string;
  /** Airline that provides the plane and the crew, when it is not the marketing airline. */
  operatedBy?: string;
  flightNumber: string;
  airplane?: string;
  travelClass?: string;
  originCode: string;
  originName: string;
  originTerminal?: string;
  departureTime: string;
  destinationCode: string;
  destinationName: string;
  destinationTerminal?: string;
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

export interface CarryAllowance {
  family: string;
  carryPieces?: number;
  carryKgEach?: number;
  carryTotalKg?: number;
  carryCm?: number[];
  carryLinearCm?: number;
  personalPieces?: number;
  personalKg?: number;
  personalItem?: number[] | 'allowed' | 'none' | 'shared';
  notes?: string;
}

export interface BaggageGuide {
  /** Only present when the fares of this cabin have different cabin baggage. */
  carryRules?: CarryAllowance[];
  flightNumbers?: string[];
  verifiedFamilies?: string[];
  carrier: string;
  cabin: CabinClass;
  directOnly: boolean;
  rules: {
    family: string;
    pieces: number | null;
    kgEach: number | null;
    totalKg: number | null;
    /** Split by booking class, which a search result does not include. */
    rbd?: boolean;
  }[];
  standardKg?: number;
  carryPieces?: number;
  carryKgEach?: number;
  carryTotalKg?: number;
  carryCm?: number[];
  carryLinearCm?: number;
  carryIncluded?: 'yes' | 'extra' | 'varies';
  personalKg?: number;
  personalPieces?: number;
  personalItem?: number[] | 'allowed' | 'none' | 'shared';
  checkedCm?: number[];
  linearCm?: number;
  firstBag?: string;
  secondBag?: string;
  feeConditions?: string;
  notes?: string;
}

export interface FlightOffer {
  baggageGuide?: BaggageGuide;
  /** Whether low-cost airlines fly the whole trip, a part of it or none of it. */
  lowCost?: 'all' | 'some' | 'none';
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
    legIndex: number;
    totalLegs: number;
    googleFlightsUrl: string | null;
    notice?: string;
  };
  priceInsights: PriceInsights | null;
  offers: FlightOffer[];
}

export interface BookingTicket {
  optionTitle?: string;
  extensions?: string[];
  marketedAs?: string[];
  logos?: string[];
  localPrices?: { currency: string; price: number }[];
  bookingPhone?: string;
  estimatedPhoneServiceFee?: number | null;
  bookWith: string;
  isAirline: boolean;
  price: number | null;
  currency: string;
  baggagePrices: string[];
  bookingUrl: string | null;
  postData: string | null;
}

export interface BookingOption extends BookingTicket {
  separateTickets: boolean;
  /** One per leg of the trip when each is bought on its own. */
  tickets?: (BookingTicket | null)[];
}

export interface BookingOptionsResponse {
  baggagePolicies?: { together: string[]; departing: string[]; returning: string[] };
  priceInsights?: PriceInsights | null;
  meta: {
    provider: ProviderId;
    cached: boolean;
    fetchedAt: string;
    currency: string;
    googleFlightsUrl: string | null;
  };
  options: BookingOption[];
}

export class ProviderError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode = 502, code = 'PROVIDER_ERROR') {
    super(message);
    this.name = 'ProviderError';
    this.statusCode = statusCode;
    this.code = code;
  }
}
