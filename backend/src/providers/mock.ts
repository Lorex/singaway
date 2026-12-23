import { findAirport } from '../data/airports.js';
import type {
  BookingOption,
  BookingOptionsParams,
  BookingOptionsResponse,
  FlightOffer,
  FlightSearchParams,
  FlightSearchResponse,
} from './types.js';

const CURRENCY_RATE_FROM_TWD: Record<string, number> = {
  TWD: 1,
  USD: 0.031,
  JPY: 4.8,
  HKD: 0.24,
  SGD: 0.042,
  EUR: 0.029,
};

const CABIN_MULTIPLIER: Record<string, number> = {
  economy: 1,
  premium_economy: 1.45,
  business: 2.6,
  first: 4.2,
};

function convertFromTwd(twdAmount: number, currency: string): number {
  const rate = CURRENCY_RATE_FROM_TWD[currency] ?? CURRENCY_RATE_FROM_TWD.TWD;
  const converted = twdAmount * rate;
  if (currency === 'TWD' || currency === 'JPY') {
    return Math.round(converted / 50) * 50;
  }
  return Math.round(converted);
}

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) % 100000;
  }
  return hash;
}

function addMinutesToTime(dateStr: string, hour: number, minute: number, addMins: number): string {
  const base = new Date(`${dateStr}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`);
  base.setUTCMinutes(base.getUTCMinutes() + addMins);
  const yyyy = base.getUTCFullYear();
  const mm = String(base.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(base.getUTCDate()).padStart(2, '0');
  const hh = String(base.getUTCHours()).padStart(2, '0');
  const min = String(base.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function formatGoogleFlightsFallback(origin: string, destination: string, date: string, currency: string): string {
  const query = `${origin} to ${destination} on ${date}`;
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(query)}&curr=${encodeURIComponent(currency)}`;
}

interface MockTemplate {
  code: string;
  airline: string;
  flightNo: string;
  airplane: string;
  depHour: number;
  depMin: number;
  durationMins: number;
  baseTwd: number;
  isBest: boolean;
  legroom: string;
  extensions: string[];
  carbonDiff: number;
  layoverCode?: string;
  layoverName?: string;
  layoverMins?: number;
  secondFlightNo?: string;
  secondAirline?: string;
  secondDurationMins?: number;
  overnight?: boolean;
}

const TEMPLATES: MockTemplate[] = [
  {
    code: 'BR',
    airline: '長榮航空 EVA Air',
    flightNo: 'BR 198',
    airplane: 'Boeing 787-10',
    depHour: 8,
    depMin: 50,
    durationMins: 195,
    baseTwd: 12450,
    isBest: true,
    legroom: '32 英吋',
    extensions: ['含免費隨身行李', '含機上餐點', '椅背娛樂螢幕與充電插座'],
    carbonDiff: -8,
  },
  {
    code: 'JX',
    airline: '星宇航空 STARLUX',
    flightNo: 'JX 800',
    airplane: 'Airbus A350-900',
    depHour: 8,
    depMin: 30,
    durationMins: 190,
    baseTwd: 13200,
    isBest: true,
    legroom: '31 英吋',
    extensions: ['含免費隨身行李與託運行李', '免費機上文字訊息 Wi-Fi', '機上餐點'],
    carbonDiff: -14,
  },
  {
    code: 'CI',
    airline: '中華航空 China Airlines',
    flightNo: 'CI 100',
    airplane: 'Airbus A330-300',
    depHour: 9,
    depMin: 30,
    durationMins: 200,
    baseTwd: 11850,
    isBest: true,
    legroom: '31 英吋',
    extensions: ['含免費隨身行李與託運行李', '含機上餐點'],
    carbonDiff: -2,
  },
  {
    code: 'IT',
    airline: '台灣虎航 Tigerair',
    flightNo: 'IT 200',
    airplane: 'Airbus A320neo',
    depHour: 6,
    depMin: 35,
    durationMins: 205,
    baseTwd: 7450,
    isBest: false,
    legroom: '28 英吋',
    extensions: ['廉價航空：託運行李另計', '不含機上餐點'],
    carbonDiff: -19,
  },
  {
    code: 'MM',
    airline: '樂桃航空 Peach',
    flightNo: 'MM 620',
    airplane: 'Airbus A321LR',
    depHour: 2,
    depMin: 25,
    durationMins: 210,
    baseTwd: 6890,
    isBest: false,
    legroom: '28 英吋',
    extensions: ['廉價航空：紅眼航班', '託運行李另計'],
    carbonDiff: -17,
  },
  {
    code: 'NH',
    airline: '全日空 ANA',
    flightNo: 'NH 852',
    airplane: 'Boeing 787-8',
    depHour: 13,
    depMin: 35,
    durationMins: 185,
    baseTwd: 14100,
    isBest: false,
    legroom: '34 英吋',
    extensions: ['含 2 件託運行李', '寬敞腿部空間', '機上餐點與飲品'],
    carbonDiff: -6,
  },
  {
    code: 'CX',
    airline: '國泰航空 Cathay Pacific',
    flightNo: 'CX 407',
    airplane: 'Airbus A330-300',
    depHour: 7,
    depMin: 55,
    durationMins: 115,
    baseTwd: 9650,
    isBest: false,
    legroom: '32 英吋',
    extensions: ['含託運行李', '轉機 1 次'],
    carbonDiff: 12,
    layoverCode: 'HKG',
    layoverName: '香港國際機場',
    layoverMins: 130,
    secondFlightNo: 'CX 504',
    secondAirline: '國泰航空 Cathay Pacific',
    secondDurationMins: 255,
    overnight: false,
  },
  {
    code: 'SQ',
    airline: '新加坡航空 Singapore Airlines',
    flightNo: 'SQ 879',
    airplane: 'Boeing 787-10',
    depHour: 17,
    depMin: 40,
    durationMins: 270,
    baseTwd: 15800,
    isBest: false,
    legroom: '32 英吋',
    extensions: ['過夜轉機', '含免費 Wi-Fi（會員）', '含託運行李'],
    carbonDiff: 22,
    layoverCode: 'SIN',
    layoverName: '樟宜機場',
    layoverMins: 320,
    secondFlightNo: 'SQ 638',
    secondAirline: '新加坡航空 Singapore Airlines',
    secondDurationMins: 420,
    overnight: true,
  },
];

export function searchMockFlights(params: FlightSearchParams): FlightSearchResponse {
  const origins = params.origin.split(',');
  const destinations = params.destination.split(',');
  if (origins.length * destinations.length === 1) return searchMockRoute(params);
  // A few flights for each route of an area.
  const routes = origins.flatMap((origin) =>
    destinations.map((destination) => searchMockRoute({ ...params, origin, destination })),
  );
  return {
    ...routes[0],
    priceInsights: null,
    offers: routes.flatMap(({ offers }, i) => offers.filter((_, j) => (i + j) % 3 === 0)),
  };
}

function searchMockRoute(params: FlightSearchParams): FlightSearchResponse {
  const totalLegs =
    params.tripType === 'multi_city'
      ? params.legs?.length ?? 2
      : params.tripType === 'round_trip'
        ? 2
        : 1;
  const legIndex = Math.min(
    Math.max(0, params.legIndex ?? (params.departureToken ? 1 : 0)),
    totalLegs - 1,
  );
  const isFinalLeg = legIndex === totalLegs - 1;
  const isSubsequentLeg = legIndex > 0;

  let effectiveOrigin = params.origin;
  let effectiveDestination = params.destination;
  let effectiveDate = params.outboundDate;

  if (params.tripType === 'multi_city' && params.legs && params.legs[legIndex]) {
    effectiveOrigin = params.legs[legIndex].origin;
    effectiveDestination = params.legs[legIndex].destination;
    effectiveDate = params.legs[legIndex].date;
  } else if (params.tripType === 'round_trip' && isSubsequentLeg) {
    effectiveOrigin = params.destination;
    effectiveDestination = params.origin;
    effectiveDate = params.returnDate ?? params.outboundDate;
  }

  const originAirport = findAirport(effectiveOrigin);
  const destinationAirport = findAirport(effectiveDestination);
  const originName = originAirport?.nameZh ?? effectiveOrigin;
  const destinationName = destinationAirport?.nameZh ?? effectiveDestination;

  const seed = hashSeed(`${effectiveOrigin}-${effectiveDestination}-${effectiveDate}-${legIndex}-${params.currency}`);
  const tripMultiplier =
    params.tripType === 'multi_city'
      ? 1.0 + (totalLegs - 2) * 0.28
      : params.tripType === 'round_trip'
        ? 1.0
        : 0.62;
  const cabinMultiplier = CABIN_MULTIPLIER[params.cabinClass] ?? 1;
  const fallbackUrl = formatGoogleFlightsFallback(
    effectiveOrigin,
    effectiveDestination,
    effectiveDate,
    params.currency,
  );

  const offers: FlightOffer[] = TEMPLATES.map((tpl, idx) => {
    const jitter = ((seed + idx * 173 + legIndex * 97) % 1400) - 500;
    const rawTwd = Math.max(4200, (tpl.baseTwd + jitter) * tripMultiplier * cabinMultiplier * params.adults);
    const price = convertFromTwd(rawTwd, params.currency);

    const depHourShifted = (tpl.depHour + legIndex * 2) % 24;
    const depTime = addMinutesToTime(effectiveDate, depHourShifted, tpl.depMin, 0);
    const flightNoDisplay =
      legIndex === 0
        ? tpl.flightNo
        : tpl.flightNo.replace(/\d+$/, (n) => String(Number(n) + legIndex));
    const isStop = Boolean(tpl.layoverCode && tpl.secondFlightNo && tpl.secondDurationMins && tpl.layoverMins);

    const tokenPayload = `mock_${params.tripType}_leg${legIndex}_${tpl.code}_${idx}_${price}`;
    const departureToken = !isFinalLeg ? `dep_${tokenPayload}` : null;
    const bookingToken = isFinalLeg ? `book_${tokenPayload}` : null;

    if (isStop) {
      const firstArr = addMinutesToTime(effectiveDate, depHourShifted, tpl.depMin, tpl.durationMins);
      const secondDep = addMinutesToTime(
        effectiveDate,
        depHourShifted,
        tpl.depMin,
        tpl.durationMins + tpl.layoverMins!,
      );
      const finalArr = addMinutesToTime(
        effectiveDate,
        depHourShifted,
        tpl.depMin,
        tpl.durationMins + tpl.layoverMins! + tpl.secondDurationMins!,
      );
      const totalDuration = tpl.durationMins + tpl.layoverMins! + tpl.secondDurationMins!;
      const typicalCarbon = 310;

      return {
        id: `mock_leg${legIndex}_${effectiveOrigin}_${effectiveDestination}_${effectiveDate}_${flightNoDisplay.replace(/\s+/g, '')}`,
        provider: 'mock',
        isBest: tpl.isBest,
        price,
        currency: params.currency,
        totalDurationMinutes: totalDuration,
        stops: 1,
        airlines: [tpl.airline],
        airlineLogo: null,
        segments: [
          {
            airline: tpl.airline,
            flightNumber: flightNoDisplay,
            airplane: tpl.airplane,
            travelClass: params.cabinClass,
            originCode: effectiveOrigin,
            originName,
            departureTime: depTime,
            destinationCode: tpl.layoverCode!,
            destinationName: tpl.layoverName ?? tpl.layoverCode!,
            arrivalTime: firstArr,
            durationMinutes: tpl.durationMins,
            legroom: tpl.legroom,
            extensions: tpl.extensions,
          },
          {
            airline: tpl.secondAirline ?? tpl.airline,
            flightNumber: tpl.secondFlightNo!,
            airplane: tpl.airplane,
            travelClass: params.cabinClass,
            originCode: tpl.layoverCode!,
            originName: tpl.layoverName ?? tpl.layoverCode!,
            departureTime: secondDep,
            destinationCode: effectiveDestination,
            destinationName,
            arrivalTime: finalArr,
            durationMinutes: tpl.secondDurationMins!,
            legroom: tpl.legroom,
            extensions: tpl.extensions,
          },
        ],
        layovers: [
          {
            airportCode: tpl.layoverCode!,
            airportName: tpl.layoverName ?? tpl.layoverCode!,
            durationMinutes: tpl.layoverMins!,
            overnight: Boolean(tpl.overnight),
          },
        ],
        carbonEmissions: {
          thisFlightKg: Math.round(typicalCarbon * (1 + tpl.carbonDiff / 100)),
          typicalKg: typicalCarbon,
          differencePercent: tpl.carbonDiff,
        },
        extensions: tpl.extensions,
        departureToken,
        bookingToken,
        bookingUrl: fallbackUrl,
      };
    }

    const arrTime = addMinutesToTime(effectiveDate, depHourShifted, tpl.depMin, tpl.durationMins);
    const typicalCarbon = 240;

    return {
      id: `mock_leg${legIndex}_${effectiveOrigin}_${effectiveDestination}_${effectiveDate}_${flightNoDisplay.replace(/\s+/g, '')}`,
      provider: 'mock',
      isBest: tpl.isBest,
      price,
      currency: params.currency,
      totalDurationMinutes: tpl.durationMins,
      stops: 0,
      airlines: [tpl.airline],
      airlineLogo: null,
      segments: [
        {
          airline: tpl.airline,
          flightNumber: flightNoDisplay,
          airplane: tpl.airplane,
          travelClass: params.cabinClass,
          originCode: effectiveOrigin,
          originName,
          departureTime: depTime,
          destinationCode: effectiveDestination,
          destinationName,
          arrivalTime: arrTime,
          durationMinutes: tpl.durationMins,
          legroom: tpl.legroom,
          extensions: tpl.extensions,
        },
      ],
      layovers: [],
      carbonEmissions: {
        thisFlightKg: Math.round(typicalCarbon * (1 + tpl.carbonDiff / 100)),
        typicalKg: typicalCarbon,
        differencePercent: tpl.carbonDiff,
      },
      extensions: tpl.extensions,
      departureToken,
      bookingToken,
      bookingUrl: fallbackUrl,
    };
  });

  const prices = offers
    .map((o) => o.price)
    .filter((p): p is number => p !== null)
    .sort((a, b) => a - b);
  const lowestPrice = prices[0] ?? null;
  const lowRange = convertFromTwd(9000 * tripMultiplier * cabinMultiplier * params.adults, params.currency);
  const highRange = convertFromTwd(15500 * tripMultiplier * cabinMultiplier * params.adults, params.currency);

  const priceLevel =
    lowestPrice === null
      ? null
      : lowestPrice < lowRange
        ? 'low'
        : lowestPrice > highRange
          ? 'high'
          : 'typical';

  return {
    meta: {
      provider: 'mock',
      cached: false,
      fetchedAt: new Date().toISOString(),
      currency: params.currency,
      tripType: params.tripType,
      step: isSubsequentLeg ? 'return' : 'outbound',
      legIndex,
      totalLegs,
      googleFlightsUrl: fallbackUrl,
      notice: '目前顯示模擬資料（不消耗 SerpApi 查詢額度）。',
    },
    priceInsights: {
      lowestPrice,
      priceLevel,
      typicalPriceRange: [lowRange, highRange],
    },
    offers,
  };
}

export function fetchMockBookingOptions(params: BookingOptionsParams): BookingOptionsResponse {
  const tokenParts = (params.bookingToken ?? '').split('_');
  const lastNumber = Number(tokenParts[tokenParts.length - 1]);
  const basePrice =
    Number.isFinite(lastNumber) && lastNumber > 0
      ? lastNumber
      : convertFromTwd(11850 * params.adults, params.currency);

  const round = (val: number) =>
    params.currency === 'TWD' || params.currency === 'JPY'
      ? Math.round(val / 10) * 10
      : Math.round(val);

  const firstOrigin = params.legs?.[0]?.origin ?? params.origin;
  const firstDest = params.legs?.[0]?.destination ?? params.destination;
  const firstDate = params.legs?.[0]?.date ?? params.outboundDate;
  const googleFlightsUrl = formatGoogleFlightsFallback(firstOrigin, firstDest, firstDate, params.currency);

  const options: BookingOption[] = [
    {
      bookWith: '航空公司官網',
      optionTitle: '標準票',
      extensions: ['免費選位', '改票需付費', '不可退票', '含機上餐點'],
      isAirline: true,
      price: round(basePrice),
      currency: params.currency,
      baggagePrices: ['含 1 件隨身行李', '依票價含 1 件託運行李（23 kg）'],
      separateTickets: false,
      bookingUrl: googleFlightsUrl,
      postData: null,
    },
    {
      bookWith: 'Trip.com',
      optionTitle: '輕量票',
      extensions: ['選位需付費', '不可退票', '不可改票'],
      isAirline: false,
      price: round(basePrice * 0.985),
      currency: params.currency,
      baggagePrices: ['含 1 件隨身行李', '第 1 件託運行李（20 kg）：' + convertFromTwd(1200, params.currency)],
      separateTickets: false,
      bookingUrl: googleFlightsUrl,
      postData: null,
    },
    {
      bookWith: 'Agoda Flights',
      optionTitle: '基本票',
      extensions: ['選位費：' + convertFromTwd(350, params.currency), '可付費退票'],
      isAirline: false,
      price: round(basePrice * 1.015),
      currency: params.currency,
      baggagePrices: ['含 1 件隨身行李', '可加購託運行李'],
      separateTickets: false,
      bookingUrl: googleFlightsUrl,
      postData: null,
    },
    {
      bookWith: 'Expedia 智遊網',
      isAirline: false,
      price: round(basePrice * 1.032),
      currency: params.currency,
      baggagePrices: ['含 1 件隨身行李', '含 1 件託運行李'],
      separateTickets: false,
      bookingUrl: googleFlightsUrl,
      postData: null,
    },
    {
      bookWith: '易遊網 ezTravel',
      isAirline: false,
      price: round(basePrice * 1.045),
      currency: params.currency,
      baggagePrices: ['含 1 件隨身行李', '台灣在地客服開票'],
      separateTickets: false,
      bookingUrl: googleFlightsUrl,
      postData: null,
    },
  ].sort((a, b) => (a.price ?? 0) - (b.price ?? 0));

  return {
    meta: {
      provider: 'mock',
      cached: false,
      fetchedAt: new Date().toISOString(),
      currency: params.currency,
      googleFlightsUrl,
    },
    options,
  };
}
