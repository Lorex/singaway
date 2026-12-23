import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseSerpApiBookingOptionsResponse,
  bookingParameters,
  parseSerpApiSearchResponse,
  type RawSerpApiBookingOptionsResponse,
  type RawSerpApiSearchResponse,
} from './serpapi.js';
import type { FlightSearchParams } from './types.js';
import { searchSerpApiFlights } from './serpapi.js';

const sampleParams: FlightSearchParams = {
  origin: 'TPE',
  destination: 'NRT',
  outboundDate: '2027-01-15',
  returnDate: '2027-01-20',
  tripType: 'round_trip',
  adults: 1,
  cabinClass: 'economy',
  currency: 'TWD',
  provider: 'serpapi',
};

describe('parseSerpApiSearchResponse', () => {
  it('normalizes best_flights, other_flights, layovers, carbon emissions, price insights, and tokens', () => {
    const raw: RawSerpApiSearchResponse = {
      search_metadata: {
        google_flights_url: 'https://www.google.com/travel/flights?q=tpe-nrt',
      },
      price_insights: {
        lowest_price: 11200,
        price_level: 'low',
        typical_price_range: [12000, 16500],
      },
      best_flights: [
        {
          flights: [
            {
              departure_airport: { id: 'TPE', name: '桃園國際機場', time: '2027-01-15 08:50' },
              arrival_airport: { id: 'NRT', name: '成田國際機場', time: '2027-01-15 12:55' },
              duration: 185,
              airplane: 'Boeing 787-10',
              airline: 'EVA Air',
              airline_logo: 'https://example.com/br.png',
              travel_class: 'Economy',
              flight_number: 'BR 198',
              legroom: '32 in',
              extensions: ['In-seat power'],
            },
          ],
          total_duration: 185,
          carbon_emissions: {
            this_flight: 215000,
            typical_for_this_route: 240000,
            difference_percent: -10,
          },
          price: 12450,
          departure_token: 'dep_tok_123',
        },
      ],
      other_flights: [
        {
          flights: [
            {
              departure_airport: { id: 'TPE', name: '桃園國際機場', time: '2027-01-15 07:00' },
              arrival_airport: { id: 'HKG', name: '香港國際機場', time: '2027-01-15 09:00' },
              duration: 120,
              airline: 'Cathay Pacific',
              plane_and_crew_by: 'Cathay Dragon',
              flight_number: 'CX 407',
            },
            {
              departure_airport: { id: 'HKG', name: '香港國際機場', time: '2027-01-15 11:00' },
              arrival_airport: { id: 'NRT', name: '成田國際機場', time: '2027-01-15 16:05' },
              duration: 245,
              airline: 'Cathay Pacific',
              flight_number: 'CX 504',
            },
          ],
          layovers: [
            { id: 'HKG', name: '香港國際機場', duration: 120, overnight: false },
          ],
          total_duration: 485,
          price: 11200,
          booking_token: 'book_tok_456',
        },
      ],
    };

    const result = parseSerpApiSearchResponse(raw, sampleParams);

    assert.equal(result.meta.provider, 'serpapi');
    assert.equal(result.meta.step, 'outbound');
    assert.equal(result.meta.legIndex, 0);
    assert.equal(result.meta.totalLegs, 2);
    assert.equal(result.meta.googleFlightsUrl, 'https://www.google.com/travel/flights?q=tpe-nrt');
    assert.deepEqual(result.priceInsights, {
      lowestPrice: 11200,
      priceLevel: 'low',
      typicalPriceRange: [12000, 16500],
    });
    assert.equal(result.offers.length, 2);

    const best = result.offers[0];
    assert.equal(best.isBest, true);
    assert.equal(best.segments[0].travelClass, 'Economy');
    assert.equal(best.stops, 0);
    assert.equal(best.price, 12450);
    assert.equal(best.departureToken, 'dep_tok_123');
    assert.equal(best.segments[0].operatedBy, undefined);
    assert.equal(result.offers[1].segments[0].operatedBy, 'Cathay Dragon');
    assert.deepEqual(best.carbonEmissions, {
      thisFlightKg: 215,
      typicalKg: 240,
      differencePercent: -10,
    });

    const other = result.offers[1];
    assert.equal(other.segments[0].travelClass, undefined);
    assert.equal(other.isBest, false);
    assert.equal(other.stops, 1);
    assert.equal(other.layovers.length, 1);
    assert.equal(other.layovers[0].airportCode, 'HKG');
    assert.equal(other.bookingToken, 'book_tok_456');
  });

  it('parses multi_city leg metadata and segment fallbacks accurately', () => {
    const multiParams: FlightSearchParams = {
      origin: 'TPE',
      destination: 'NRT',
      outboundDate: '2027-01-15',
      tripType: 'multi_city',
      legs: [
        { origin: 'TPE', destination: 'NRT', date: '2027-01-15' },
        { origin: 'NRT', destination: 'KIX', date: '2027-01-18' },
        { origin: 'KIX', destination: 'TPE', date: '2027-01-22' },
      ],
      legIndex: 1,
      adults: 1,
      cabinClass: 'economy',
      currency: 'TWD',
      provider: 'serpapi',
      departureToken: 'dep_leg0',
    };

    const raw: RawSerpApiSearchResponse = {
      best_flights: [
        {
          flights: [
            {
              departure_airport: { time: '2027-01-18 10:00' },
              arrival_airport: { time: '2027-01-18 11:25' },
              duration: 85,
              airline: 'ANA',
              flight_number: 'NH 95',
            },
          ],
          total_duration: 85,
          price: 15800,
          departure_token: 'dep_leg1',
        },
      ],
    };

    const result = parseSerpApiSearchResponse(raw, multiParams);
    assert.equal(result.meta.legIndex, 1);
    assert.equal(result.meta.totalLegs, 3);
    assert.equal(result.meta.step, 'return');
    assert.equal(result.offers[0].segments[0].originCode, 'NRT');
    assert.equal(result.offers[0].segments[0].destinationCode, 'KIX');
    assert.equal(result.offers[0].departureToken, 'dep_leg1');
  });

  it('returns empty offers with notice when SerpApi reports no results', () => {
    const raw: RawSerpApiSearchResponse = {
      error: "Google Flights hasn't returned any results for this query.",
    };
    const result = parseSerpApiSearchResponse(raw, sampleParams);
    assert.equal(result.offers.length, 0);
    assert.ok(result.meta.notice);
  });
});

describe('parseSerpApiBookingOptionsResponse', () => {
  it('supports together, separate_tickets, and flat formats and sorts ascending by price', () => {
    const raw: RawSerpApiBookingOptionsResponse = {
      search_metadata: {
        google_flights_url: 'https://www.google.com/travel/flights/booking',
      },
      booking_options: [
        {
          together: {
            book_with: 'EVA Air',
            airline: true,
            price: 12900,
            baggage_prices: ['1 free checked bag'],
            booking_request: {
              url: 'https://airline.example/book',
              post_data: 'u=abc',
            },
          },
        },
        {
          separate_tickets: true,
          departing: {
            book_with: 'Peach',
            airline: true,
            price: 4500,
            baggage_prices: ['Carry-on only'],
            booking_request: { url: 'https://peach.example' },
          },
          returning: {
            book_with: 'Tigerair',
            airline: true,
            price: 5200,
            baggage_prices: ['Carry-on only'],
            booking_request: { url: 'https://tigerair.example' },
          },
        },
        {
          book_with: 'Trip.com',
          airline: false,
          price: 11800,
          baggage_prices: ['1 free carry-on'],
          booking_request: { url: 'https://trip.example' },
        },
        // The cheapest one, but nowhere to book it.
        { book_with: 'ly.com', price: 9000 },
      ],
    };

    const result = parseSerpApiBookingOptionsResponse(raw, 'TWD');

    assert.equal(result.options.length, 3);
    assert.equal(result.options[0].bookWith, 'Peach + Tigerair');
    assert.equal(result.options[0].price, 9700);
    assert.equal(result.options[0].separateTickets, true);
    assert.equal(result.options[1].bookWith, 'Trip.com');
    assert.equal(result.options[1].price, 11800);
    assert.equal(result.options[1].bookingUrl, 'https://trip.example');
    assert.equal(result.options[2].bookWith, 'EVA Air');
    assert.equal(result.options[2].isAirline, true);
    assert.equal(result.options[2].postData, 'u=abc');
  });
});

describe('booking fare details', () => {
  it('keeps fare rules, seller metadata and route-level baggage policies separate', () => {
    const data = parseSerpApiBookingOptionsResponse({
      baggage_prices: { together: ['1st checked bag: 99-187'], returning: ['No checked bags'] },
      price_insights: { lowest_price: 188, price_level: 'low' },
      booking_options: [
        { together: {
          book_with: 'BA', option_title: 'Economy Plus', price: 199,
          baggage_prices: ['1st checked bag up to 23 kg free'],
          extensions: ['Seat selection for a fee', 'No refunds', 'No refunds'],
          marketed_as: ['BA 303'], airline_logos: ['https://example.org/ba.png'],
          local_prices: [{ currency: 'EUR', price: 173 }, { currency: 'TWD' }],
          booking_phone: '123456', estimated_phone_service_fee: 0,
        } },
        { book_with: 'BA', price: 188, option_title: 'Basic', extensions: ['No refunds'], booking_request: { url: 'https://example.org/ba' } },
      ],
    }, 'USD');
    assert.equal(data.priceInsights?.lowestPrice, 188);
    assert.deepEqual(data.baggagePolicies?.returning, ['No checked bags']);
    assert.equal(data.options[0].optionTitle, 'Basic');
    assert.deepEqual(data.options[0].baggagePrices, []);
    const plus = data.options[1];
    assert.equal(plus.optionTitle, 'Economy Plus');
    assert.equal(plus.bookingPhone, '123456');
    assert.equal(plus.estimatedPhoneServiceFee, 0);
    assert.deepEqual(plus.marketedAs, ['BA 303']);
    assert.deepEqual(plus.localPrices, [{ currency: 'EUR', price: 173 }]);
    assert.deepEqual(plus.extensions, ['Seat selection for a fee', 'No refunds']);
    assert.deepEqual(plus.baggagePrices, ['1st checked bag up to 23 kg free']);
  });

  it('does not combine different ticket policies or report a partial price as the total', () => {
    const { options } = parseSerpApiBookingOptionsResponse({
      booking_options: [{
        departing: { book_with: 'A', price: 100, baggage_prices: ['20 kg'], booking_request: {url: 'https://example.org/a'} },
        returning: { book_with: 'B', baggage_prices: ['30 kg'], booking_request: {url: 'https://example.org/b', post_data: 'id=2'} },
      }],
    }, 'TWD');
    assert.equal(options[0].price, null);
    assert.deepEqual(options[0].baggagePrices, []);
    assert.deepEqual(options[0].tickets?.[0]?.baggagePrices, ['20 kg']);
    assert.deepEqual(options[0].tickets?.[1]?.baggagePrices, ['30 kg']);
    assert.equal(options[0].tickets?.[1]?.postData, 'id=2');
  });

  it('keeps the price and link of every ticket of a multi-city trip', () => {
    const flight = (book_with: string, price: number, link = true) => ({
      book_with, price, ...(link && { booking_request: { url: 'https://example.org/clk', post_data: 'u=' + book_with } }),
    });
    const together = (price: number) => ({ book_with: 'x', price, marketed_as: ['IT 792', 'SL 391'] });
    const { options } = parseSerpApiBookingOptionsResponse({
      booking_options: [
        { separate_tickets: true, together: together(21006), flight_1: flight('ly.com', 7772), flight_2: flight('Agoda', 13234) },
        { separate_tickets: true, together: together(26681), flight_1: flight('Jetstar', 10726), flight_2: flight('HK Express', 10804), flight_3: flight('HK Express', 5151) },
        { separate_tickets: true, together: together(100), flight_1: flight('A', 50), flight_2: flight('B', 50, false) },
      ],
    }, 'TWD');
    assert.deepEqual(options.map((o) => [o.bookWith, o.price, o.tickets?.map((t) => [t?.price, t?.postData])]), [
      ['ly.com + Agoda', 21006, [[7772, 'u=ly.com'], [13234, 'u=Agoda']]],
      ['Jetstar + HK Express', 26681, [[10726, 'u=Jetstar'], [10804, 'u=HK Express'], [5151, 'u=HK Express']]],
    ]);
  });
});

describe('bookingParameters', () => {
  const outbound = [
    { flight_number: 'GK14', departure_id: 'TPE', arrival_id: 'NRT', date: '2027-01-15' },
  ];
  const inbound = [
    { flight_number: 'IT203', departure_id: 'NRT', arrival_id: 'TPE', date: '2027-01-20' },
  ];
  it('pins either a round trip or one-way without adding conflicting search parameters', () => {
    for (const round of [true, false]) {
      const selectedFlights = round ? { outbound, return: inbound } : { outbound };
      const query = bookingParameters({
        ...sampleParams, selectedFlights, tripType: round ? 'round_trip' : 'one_way',
      });
      assert.equal(query.get('type'), round ? '1' : '2');
      assert.deepEqual(JSON.parse(query.get('selected_flights_json')!), selectedFlights);
      assert.equal(query.get('travel_class'), '1');
      for (const param of ['booking_token', 'departure_token', 'multi_city_json', 'outbound_date']) {
        assert.equal(query.has(param), false);
      }
    }
  });
  it('keeps regular booking requests on the token path', () => {
    const query = bookingParameters({ ...sampleParams, bookingToken: 'book' });
    assert.equal(query.get('booking_token'), 'book');
    assert.equal(query.get('return_date'), sampleParams.returnDate);
    assert.equal(query.has('selected_flights_json'), false);
  });
});

it('asks for every flight, and searches deeper between several airports', async (t) => {
  const asked: URLSearchParams[] = [];
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    asked.push(new URL(url).searchParams);
    return Response.json({ best_flights: [], other_flights: [] });
  });
  const params: FlightSearchParams = {
    origin: 'TPE', destination: 'KIX', outboundDate: '2027-01-15', tripType: 'one_way', adults: 1,
    cabinClass: 'economy', currency: 'TWD', provider: 'serpapi',
  };
  await searchSerpApiFlights(params, 'key');
  await searchSerpApiFlights({ ...params, origin: 'TPE,KHH' }, 'key');
  assert.deepEqual(asked.map((a) => [a.get('show_hidden'), a.get('deep_search')]), [['true', null], ['true', 'true']]);
  assert.equal(asked[1].get('departure_id'), 'TPE,KHH');
});
