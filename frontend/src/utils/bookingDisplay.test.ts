import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { BookingOption } from '../types/flight';
import { bookingDisplay, seller } from './bookingDisplay';

const quote = (bookWith: string, price: number | null, isAirline = false): BookingOption => ({
  bookWith, price, isAirline, currency: 'TWD', bookingUrl: '#', postData: null,
  baggagePrices: ['1 free carry-on'], separateTickets: false,
});
const flights = [
  { airline: '台灣虎航', flightNumber: 'IT 792' },
  { airline: '泰國獅航', flightNumber: 'SL 391' },
];
const tiger = { ...quote('Tigerair Taiwan', 7998, true), logos: ['/IT.png'] };
const lion = { ...quote('Thai Lion Air', 13656, true), logos: ['/SL.png'] };

it('orders airlines then sellers by price without changing the source or losing the overall minimum', () => {
  const raw = [quote('ly.com', 7772), quote('Agoda', 7845), lion, tiger];
  const { options, minimum } = bookingDisplay(raw, flights, false);
  assert.deepEqual(options.map((o) => o.bookWith), ['台灣虎航', '泰國獅航', 'ly.com', 'Agoda']);
  assert.equal(minimum, 7772);
  assert.equal(raw[0].bookWith, 'ly.com');
  assert.equal(raw[3].bookWith, 'Tigerair Taiwan');
});

it('keeps equal sellers stable, exposes every tied minimum, and puts missing prices last in each group', () => {
  const raw = [quote('A', null), quote('B', null, true), tiger,
    ...['C', 'D', 'E', 'F'].map((s) => quote(s, 5000))];
  const { options, minimum } = bookingDisplay(raw, flights, false);
  assert.deepEqual(options.map((o) => o.bookWith), ['台灣虎航', 'B', 'C', 'D', 'E', 'F', 'A']);
  assert.equal(minimum, 5000);
  const missing = bookingDisplay([raw[0]], flights, false);
  assert.ok(!missing.options.some((o) => o.price === missing.minimum));
});

it('does not translate a codeshare partner to the operating carrier', () => {
  const partner = { ...quote('Japan Airlines', 100, true), logos: ['/JL.png'], marketedAs: ['JL 123'] };
  assert.equal(seller(partner, flights).bookWith, 'Japan Airlines');
  assert.equal(seller(partner, [{ airline: '日本航空 Japan Airlines', flightNumber: 'JL 123' }]).bookWith, '日本航空');
  assert.equal(seller({ ...lion, marketedAs: ['IT 792'] }, flights).bookWith, '泰國獅航');
  assert.equal(seller({ ...tiger, isAirline: false }, flights).bookWith, 'Tigerair Taiwan');
});

it('resolves the generic mock airline only for a single carrier', () => {
  const mock = quote('航空公司官網', 50, true);
  assert.equal(seller(mock, flights.slice(0, 1)).bookWith, '台灣虎航');
  assert.equal(seller(mock, flights).bookWith, '航空公司官網');
});

it('filters separate tickets before ranking whole-trip offers and preserves their links otherwise', () => {
  const split = { ...quote('split', 5), separateTickets: true, tickets: [tiger, lion] };
  const raw = [split, quote('direct', 8), tiger];
  const whole = bookingDisplay(raw, flights, true);
  assert.equal(whole.minimum, 8);
  assert.deepEqual(whole.options.map((o) => o.bookWith), ['台灣虎航', 'direct']);
  const separate = bookingDisplay(raw, flights, false);
  assert.deepEqual(separate.options[1].tickets?.map((o) => o?.bookWith), ['台灣虎航', '泰國獅航']);
});
