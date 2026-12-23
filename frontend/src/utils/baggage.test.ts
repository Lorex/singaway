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
    fares: [],
  });
  assert.equal(policy(['Carry-on only']).checked, '不含託運行李');
  assert.equal(policy(['No checked bags']).checked, '不含託運行李');
  assert.equal(policy(['1st checked bag: 99-187']).checked, '第 1 件託運行李 另付 TWD 99-187');
  assert.equal(policy(['1st checked bag free']).checked, '第 1 件託運免費');
});

it('deduplicates rules without showing seller names or borrowing allowances from another ticket', () => {
  const options = ['1 free checked bag', '1 free checked bag', 'No checked bags'].map(
    (rule, i) => ({
      bookWith: 'Agent ' + i,
      currency: 'TWD',
      price: 100,
      isAirline: false,
      separateTickets: false,
      bookingUrl: null,
      postData: null,
      baggagePrices: [rule],
    }),
  );
  const data = baggageSummary(offer, { ...quotes, options }, 'returning');
  assert.equal(data.checked, null);
  assert.equal(data.fares[0].checked, '含 1 件免費託運行李');
  assert.equal(data.fares[2].checked, '不含託運行李');
  assert.doesNotMatch(JSON.stringify(data), /Agent/);
  const same = baggageSummary(offer, { ...quotes, options: options.slice(0, 2) }, 'returning');
  assert.equal(same.fares.length, 0);
  assert.equal(same.checked, '含 1 件免費託運行李');
});

it('ties a 20 kg add-on and an included 23 kg bag to their own fares', () => {
  const base = {
    bookWith: 'Seller',
    currency: 'TWD',
    isAirline: false,
    separateTickets: false,
    bookingUrl: null,
    postData: null,
  };
  const options = [
    {
      ...base,
      optionTitle: '輕量票',
      price: 11000,
      baggagePrices: ['第 1 件託運行李（20 kg）：1200'],
    },
    {
      ...base,
      optionTitle: '標準票',
      price: 11600,
      baggagePrices: ['依票價含 1 件託運行李（23 kg）'],
    },
    { ...base, price: 12000, baggagePrices: [] },
  ];
  const data = baggageSummary(offer, { ...quotes, options, baggagePolicies: undefined });
  assert.equal(data.checked, null);
  assert.equal(data.fares[0].checked, '第 1 件託運行李（20 kg） 另付 TWD 1,200');
  assert.equal(data.fares[1].title, '標準票');
  assert.equal(data.fares[1].price, 11600);
  assert.equal(data.fares[1].checked, '已含 1 件託運行李（23 kg）');
  assert.equal(data.fares[2].checked, '');
});
