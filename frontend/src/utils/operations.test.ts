import assert from 'node:assert/strict';
import { it } from 'node:test';
import { matchFlight, formatOperation } from './operations';
import { serviceText } from './flightServices';
import { fareTerms } from './fareTerms';

const s = {
  flightNumber: 'CI 0110',
  originCode: 'TPE',
  destinationCode: 'FUK',
  departureTime: '2026-12-25 06:50',
  arrivalTime: '2026-12-25 10:00',
  travelClass: 'Economy',
  airline: '華航',
  originName: '桃園',
  destinationName: '福岡',
  durationMinutes: 130,
  extensions: [],
};
const op = {
  flightNumber: 'CI110',
  date: '2026-12-25',
  departure: { iata: 'TPE', terminal: '2' },
  arrival: { iata: 'FUK', terminal: 'I' },
};
it('checks flight number, airports and date and prefers a direct match over a codeshare', () => {
  const shared = { ...op, flightNumber: 'JL5126', codeshare: 'CI110' };
  const both = matchFlight([shared, op], s)!;
  assert.equal(both.flightNumber, 'CI110');
  assert.equal(both.codeshare, 'JL5126');
  assert.equal(matchFlight([shared], s)?.flightNumber, 'JL5126');
  assert.equal(matchFlight([op], { ...s, originCode: 'TSA' }), undefined);
  assert.equal(matchFlight([op], { ...s, destinationCode: 'KIX' }), undefined);
  assert.equal(matchFlight([op], { ...s, departureTime: '2026-12-26 06:50' }), undefined);
  assert.equal(matchFlight([op], { ...s, flightNumber: 'CI111' }), undefined);
  assert.match(formatOperation({ ...both, status: 'landed' }), /已抵達/);
});
it('preserves a free checked bag with unknown weight', () => {
  const ticket = fareTerms({
    currency: 'TWD',
    baggagePrices: ['1 free carry-on', '1st checked bag free'],
  });
  assert.equal(ticket.weight, '');
  assert.equal(serviceText(ticket.checked), '第 1 件託運免費');
  assert.equal(ticket.bagFee, '免費');
  assert.equal(
    fareTerms({ currency: 'TWD', baggagePrices: ['手提行李 7 kg，託運行李 20 kg'] }).weight,
    '20 kg',
  );
});

it('provides Jetstar terminal guidance', async () => {
  const { terminalReference } = await import('./operations');
  const leg = { ...s, flightNumber: 'GK 54', destinationCode: 'KIX' };
  const second = { ...s, flightNumber: 'GK 230', originCode: 'KIX', destinationCode: 'NRT' };
  assert.equal(terminalReference(leg, false)?.terminal, '1');
  assert.equal(terminalReference(second, true)?.terminal, '3');
});
