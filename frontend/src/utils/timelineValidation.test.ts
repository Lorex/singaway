import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FlightOffer } from '../types/flight.js';
import { evaluateInternalLayover, evaluateLegGap } from './timelineValidation.js';

function makeOffer(
  id: string,
  originCode: string,
  departureTime: string,
  destinationCode: string,
  arrivalTime: string,
): FlightOffer {
  return {
    id,
    provider: 'mock',
    isBest: false,
    price: 10000,
    currency: 'TWD',
    totalDurationMinutes: 180,
    stops: 0,
    airlines: ['Test Air'],
    airlineLogo: null,
    segments: [
      {
        airline: 'Test Air',
        flightNumber: 'TA 100',
        originCode,
        originName: originCode,
        departureTime,
        destinationCode,
        destinationName: destinationCode,
        arrivalTime,
        durationMinutes: 180,
        extensions: [],
      },
    ],
    layovers: [],
    carbonEmissions: null,
    extensions: [],
    departureToken: null,
    bookingToken: null,
    bookingUrl: null,
  };
}

describe('evaluateLegGap', () => {
  it('returns ok for a normal multi-day stay between legs', () => {
    const leg1 = makeOffer('1', 'TPE', '2027-02-10 08:50', 'NRT', '2027-02-10 13:05');
    const leg2 = makeOffer('2', 'NRT', '2027-02-13 10:20', 'KIX', '2027-02-13 11:45');
    const res = evaluateLegGap(leg1, leg2, 'NRT', 'NRT');
    assert.equal(res.severity, 'ok');
    assert.equal(res.kind, 'ok');
    assert.equal(res.sameAirport, true);
  });

  it('returns error conflict when arrival is after next departure', () => {
    const leg1 = makeOffer('1', 'TPE', '2027-02-10 08:50', 'NRT', '2027-02-10 15:00');
    const leg2 = makeOffer('2', 'NRT', '2027-02-10 14:15', 'KIX', '2027-02-10 15:40');
    const res = evaluateLegGap(leg1, leg2, 'NRT', 'NRT');
    assert.equal(res.severity, 'error');
    assert.equal(res.kind, 'conflict');
    assert.equal(res.gapMinutes, -45);
  });

  it('returns error very_tight_connection for same-airport gap under 60 minutes', () => {
    const leg1 = makeOffer('1', 'TPE', '2027-02-10 08:50', 'NRT', '2027-02-10 13:00');
    const leg2 = makeOffer('2', 'NRT', '2027-02-10 13:45', 'KIX', '2027-02-10 15:10');
    const res = evaluateLegGap(leg1, leg2, 'NRT', 'NRT');
    assert.equal(res.severity, 'error');
    assert.equal(res.kind, 'very_tight_connection');
    assert.equal(res.gapMinutes, 45);
  });

  it('returns warning tight_connection for same-airport gap between 60 and 119 minutes', () => {
    const leg1 = makeOffer('1', 'TPE', '2027-02-10 08:50', 'NRT', '2027-02-10 13:00');
    const leg2 = makeOffer('2', 'NRT', '2027-02-10 14:30', 'KIX', '2027-02-10 15:55');
    const res = evaluateLegGap(leg1, leg2, 'NRT', 'NRT');
    assert.equal(res.severity, 'warning');
    assert.equal(res.kind, 'tight_connection');
    assert.equal(res.gapMinutes, 90);
  });

  it('returns warning airport_change_tight for cross-airport gap under 240 minutes', () => {
    const leg1 = makeOffer('1', 'TPE', '2027-02-10 08:50', 'NRT', '2027-02-10 13:00');
    const leg2 = makeOffer('2', 'HND', '2027-02-10 15:30', 'KIX', '2027-02-10 16:45');
    const res = evaluateLegGap(leg1, leg2, 'NRT', 'HND');
    assert.equal(res.severity, 'warning');
    assert.equal(res.kind, 'airport_change_tight');
    assert.equal(res.sameAirport, false);
  });
});

describe('evaluateInternalLayover', () => {
  it('flags warning when internal layover is under 60 minutes', () => {
    const res = evaluateInternalLayover({
      airportCode: 'HKG',
      airportName: '香港國際機場',
      durationMinutes: 45,
      overnight: false,
    });
    assert.equal(res.severity, 'warning');
    assert.ok(res.message);

    const ok = evaluateInternalLayover({
      airportCode: 'HKG',
      airportName: '香港國際機場',
      durationMinutes: 120,
      overnight: false,
    });
    assert.equal(ok.severity, 'ok');
    assert.equal(ok.message, null);
  });
});
