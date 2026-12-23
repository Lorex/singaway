import assert from 'node:assert/strict';
import { it } from 'node:test';
import { baggageSummary, comparisonBaggage } from './baggage';
import { fareTerms } from './fareTerms';
import type { BookingOptionsResponse } from '../types/flight';

const terms = (...baggagePrices: string[]) => fareTerms({ currency: 'TWD', baggagePrices });
const offer = { currency: 'TWD', extensions: [], segments: [] };
const quotes: BookingOptionsResponse = {
  meta: {
    currency: 'TWD',
    provider: 'serpapi',
    cached: false,
    googleFlightsUrl: null,
    fetchedAt: '',
  },
  options: [],
  baggagePolicies: {
    together: ['1 free carry-on'],
    departing: ['2 checked bags 23 kg each'],
    returning: ['Checked baggage: 30 kg total'],
  },
};

it('preserves piece, per-bag and total limits without calculating inferred allowances', () => {
  assert.equal(terms('2 free checked bags').weight, '');
  assert.equal(terms('託運 2 件，每件 23 公斤').weight, '每件 23 公斤');
  assert.equal(terms('Checked baggage: 2 x 23 kg').weight, '每件 23 kg');
  assert.equal(terms('託運行李總重上限 30 kg').weight, '總重 30 kg');
  assert.equal(terms('託運行李 23 kg').weight, '23 kg');
  assert.equal(baggageSummary(offer, quotes, 'departing').checked, '託運 2 件，每件 23 kg');
  assert.equal(baggageSummary(offer, quotes, 'returning').checked, '託運總重 30 kg');
  const comparison = comparisonBaggage(terms(), 'TWD', quotes.baggagePolicies);
  assert.equal(comparison.託運限重, '去程 每件 23 kg ／ 回程 總重 30 kg');
  assert.equal(comparison.隨身行李, '含 1 件隨身行李');
  assert.equal(
    comparisonBaggage(terms('No checked bags'), 'TWD', quotes.baggagePolicies, 'returning')
      .託運限重,
    '',
  );
});

it('distinguishes missing checked baggage data from explicit exclusions and fee ranges', () => {
  const policy = (together: string[]) =>
    baggageSummary(offer, {
      ...quotes,
      baggagePolicies: { together, departing: [], returning: [] },
    });
  assert.deepEqual(policy(['1 free carry-on']), {
    carry: '含 1 件隨身行李',
    checked: '',
  });
  assert.equal(policy(['Carry-on only']).checked, '不含託運行李');
  assert.equal(policy(['No checked bags']).checked, '不含託運行李');
  assert.equal(policy(['1st checked bag: 99-187']).checked, '第 1 件託運行李 另付 TWD 99-187');
  assert.equal(policy(['1st checked bag free']).checked, '第 1 件託運免費');
});

const base = {
  bookWith: 'Seller',
  currency: 'TWD',
  isAirline: false,
  separateTickets: false,
  bookingUrl: null,
  postData: null,
};

it('shows the cheapest BR 184 offer without borrowing the route or another seller’s allowance', () => {
  const options = [
    { ...base, price: null, baggagePrices: ['2 free checked bags'] },
    { ...base, price: 16004, baggagePrices: ['1 free carry-on', '1st checked bag free'] },
    { ...base, price: 15682, baggagePrices: ['1 free carry-on'] },
    { ...base, price: 15682, optionTitle: 'Plus', baggagePrices: ['2 free checked bags'] },
  ];
  const data = baggageSummary(
    { ...offer, extensions: ['2 free checked bags'] },
    { ...quotes, options },
    'departing',
  );
  assert.deepEqual(data, { carry: '含 1 件隨身行李', checked: '' });
});

it('shows only the cheapest add-on even if another ticket includes baggage', () => {
  const options = [
    { ...base, price: 11600, baggagePrices: ['依票價含 1 件託運行李（23 kg）'] },
    { ...base, price: 11000, optionTitle: 'Basic', baggagePrices: ['第 1 件託運行李（20 kg）：1200'] },
  ];
  assert.deepEqual(baggageSummary(offer, { ...quotes, options }), {
    carry: '',
    checked: '第 1 件託運行李（20 kg） 另付 TWD 1,200',
  });
});

it('chooses by total price before reading a split ticket in the requested direction', () => {
  const options = [
    { ...base, price: 12500, baggagePrices: ['No checked bags'] },
    {
      ...base,
      price: 12000,
      separateTickets: true,
      baggagePrices: [],
      tickets: {
        departing: { ...base, price: 7000, baggagePrices: ['2 free checked bags'] },
        returning: { ...base, price: 5000, optionTitle: 'Plus', baggagePrices: ['1st checked bag free'] },
      },
    },
  ];
  assert.equal(
    baggageSummary(offer, { ...quotes, options }, 'departing').checked,
    '含 2 件免費託運行李',
  );
  assert.deepEqual(baggageSummary(offer, { ...quotes, options }, 'returning'), {
    carry: '',
    checked: '第 1 件託運免費',
  });
});
