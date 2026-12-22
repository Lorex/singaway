import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseSerpApiBookingOptionsResponse,
  parseSerpApiSearchResponse,
  type RawSerpApiBookingOptionsResponse,
  type RawSerpApiSearchResponse,
} from './serpapi.js';
import type { FlightSearchParams } from './types.js';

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
            typical_for_route: 240000,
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
    assert.equal(result.meta.googleFlightsUrl, 'https://www.google.com/travel/flights?q=tpe-nrt');
    assert.deepEqual(result.priceInsights, {
      lowestPrice: 11200,
      priceLevel: 'low',
      typicalPriceRange: [12000, 16500],
    });
    assert.equal(result.offers.length, 2);

    const best = result.offers[0];
    assert.equal(best.isBest, true);
    assert.equal(best.stops, 0);
    assert.equal(best.price, 12450);
    assert.equal(best.departureToken, 'dep_tok_123');
    assert.deepEqual(best.carbonEmissions, {
      thisFlightKg: 215,
      typicalKg: 240,
      differencePercent: -10,
    });

    const other = result.offers[1];
    assert.equal(other.isBest, false);
    assert.equal(other.stops, 1);
    assert.equal(other.layovers.length, 1);
    assert.equal(other.layovers[0].airportCode, 'HKG');
    assert.equal(other.bookingToken, 'book_tok_456');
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
          },
        },
        {
          book_with: 'Trip.com',
          airline: false,
          price: 11800,
          baggage_prices: ['1 free carry-on'],
        },
      ],
    };

    const result = parseSerpApiBookingOptionsResponse(raw, 'TWD');

    assert.equal(result.options.length, 3);
    assert.equal(result.options[0].bookWith, 'Peach + Tigerair');
    assert.equal(result.options[0].price, 9700);
    assert.equal(result.options[0].separateTickets, true);
    assert.equal(result.options[1].bookWith, 'Trip.com');
    assert.equal(result.options[1].price, 11800);
    assert.equal(result.options[1].bookingUrl, 'https://www.google.com/travel/flights/booking');
    assert.equal(result.options[2].bookWith, 'EVA Air');
    assert.equal(result.options[2].isAirline, true);
    assert.equal(result.options[2].postData, 'u=abc');
  });
});
