import assert from 'node:assert/strict';
import { it } from 'node:test';
import { allowanceDiffers, baggageSummary, comparisonBaggage, vendorBaggage } from './baggage';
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
    {
      ...base,
      price: 11000,
      optionTitle: 'Basic',
      baggagePrices: ['第 1 件託運行李（20 kg）：1200'],
    },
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
        returning: {
          ...base,
          price: 5000,
          optionTitle: 'Plus',
          baggagePrices: ['1st checked bag free'],
        },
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

const guide = {
  carrier: 'BR',
  cabin: 'economy' as const,
  directOnly: false,
  carryPieces: 1,
  carryKgEach: 7,
  standardKg: 23,
  linearCm: 158,
  rules: [
    { family: 'Basic', pieces: 1, kgEach: 23, totalKg: null },
    { family: 'Up', pieces: 2, kgEach: 23, totalKg: null },
  ],
};

it('fills a known per-piece weight without claiming a checked bag from the general chart', () => {
  const get = (baggagePrices: string[], optionTitle?: string) =>
    baggageSummary(
      { ...offer, baggageGuide: guide },
      { ...quotes, options: [{ ...base, price: 10, baggagePrices, optionTitle }] },
    );
  assert.equal(get(['1 free carry-on']).checked, '');
  assert.equal(get(['1st checked bag free']).checked, '含 1 件免費託運行李，每件 23 kg（參考）');
  assert.equal(get(['2 free checked bags']).checked, '含 2 件免費託運行李，每件 23 kg（參考）');
  assert.equal(get(['No checked bags'], 'Basic').checked, '不含託運行李');
  assert.equal(get(['1st checked bag: 900'], 'Basic').checked, '第 1 件託運行李 另付 TWD 900');
  assert.equal(
    get(['1 free checked bag 20 kg each'], 'Basic').checked,
    '免費託運 1 件，每件 20 kg',
  );
  assert.equal(get([], 'Economy Basic').checked, '含 1 件免費託運行李，每件 23 kg（參考）');
  assert.equal(get([], 'Basic+').checked, '');
  assert.equal(get(['1st checked bag free'], 'Up').checked, '第 1 件託運免費');
});

it('summarizes each seller independently and separates differing outbound and return tickets', () => {
  const options = { departing: guide, returning: guide };
  const ticket = {
    ...base,
    price: 6000,
    baggagePrices: ['1 free carry-on', '1st checked bag free'],
  };
  const together = vendorBaggage(ticket, 'round_trip', options);
  assert.deepEqual(
    together.map((b) => [b.label, b.hand, b.hold]),
    [['來回', '1 × 7 kg', '1 × 23 kg']],
  );
  const separate = (baggagePrices: string[]) =>
    vendorBaggage(
      {
        ...ticket,
        separateTickets: true,
        tickets: { departing: ticket, returning: { ...ticket, baggagePrices } },
      },
      'round_trip',
      options,
    );
  assert.deepEqual(
    separate(['2 free checked bags']).map((b) => [b.label, b.hold]),
    [
      ['去程', '1 × 23 kg'],
      ['回程', '2 × 23 kg'],
    ],
  );
  assert.equal(separate(['Carry-on only'])[1].hold, '無');
  assert.equal(separate(['1st checked bag: TWD 1200'])[1].hold, '另購');
  assert.equal(separate(['1 free carry-on'])[1].hold, 'N/A');
  assert.equal(separate(['1st checked bag free', '2nd checked bag: 1200'])[0].hold, '1 × 23 kg');
  assert.equal(vendorBaggage(ticket, 'one_way', options)[0].label, '單程');
  const none = vendorBaggage(
    { ...ticket, baggagePrices: ['Personal item only'] },
    'one_way',
    options,
  );
  assert.equal(none[0].hand, '無');
  assert.equal(none[0].hold, '無');
  assert.equal(none[0].reference, false);
});

it('matches BR 198 separately from a Japanese domestic connection in a multi-city quote', () => {
  const ticket = {
    ...base,
    price: 66062,
    marketedAs: ['BR 198', 'JL 3009', 'JL 2001'],
    baggagePrices: ['1 free carry-on', '2 free checked bags'],
  };
  const br = { ...guide, flightNumbers: ['BR198'] };
  const jl = {
    carrier: 'JL',
    cabin: 'economy' as const,
    directOnly: false,
    rules: [],
    flightNumbers: ['JL3009', 'JL2001'],
    carryPieces: 1,
    carryTotalKg: 10,
  };
  const guides = { multi: [br, jl] };
  assert.deepEqual(
    vendorBaggage(ticket, 'multi_city', guides).map((b) => [b.label, b.hand, b.hold]),
    [
      ['第 1 段', '1 × 7 kg', '2 × 23 kg'],
      ['第 2 段', '10 kg', '2 件'],
    ],
  );
  const changed = { ...ticket, marketedAs: ['NH 1234', 'JL 3009', 'JL 2001'] };
  assert.equal(vendorBaggage(changed, 'multi_city', guides)[0].hold, '2 件');
  const comparison = comparisonBaggage(
    fareTerms(ticket),
    'TWD',
    undefined,
    undefined,
    guides,
    ticket,
  );
  assert.equal(comparison.託運限重, '第 1 段 每件 23 kg（參考） ／ 第 2 段 N/A');
  assert.equal(vendorBaggage(ticket, 'multi_city', { multi: [br, br, br] })[0].label, '全程');
});

it('keeps CI 121 cabin references when Expedia markets the selected return as JL 5133', () => {
  const ticket = {
    ...base,
    bookWith: 'Expedia',
    price: 12565,
    marketedAs: ['NU 308', 'JL 5133'],
    baggagePrices: ['1 free carry-on'],
  };
  const families = ['特惠', '基本', '標準', '靈活'];
  const returning = {
    ...guide,
    carrier: 'CI',
    flightNumbers: ['CI121'],
    verifiedFamilies: families,
    rules: families.map((family, i) => ({
      family,
      pieces: i < 2 ? 1 : 2,
      kgEach: 23,
      totalKg: null,
    })),
  };
  const departing = {
    ...guide,
    carrier: 'NU',
    flightNumbers: ['NU308'],
    carryKgEach: undefined,
    carryTotalKg: 10,
    rules: [{ family: '*', pieces: 2, kgEach: 23, totalKg: null }],
  };
  const guides = { departing, returning };
  const rows = vendorBaggage(ticket, 'round_trip', guides);
  assert.deepEqual(
    rows.map((b) => [b.label, b.hand, b.hold]),
    [
      ['去程', '10 kg', '2 × 23 kg'],
      ['回程', '1 × 7 kg', '1–2 × 23 kg'],
    ],
  );
  assert.ok(rows[1].details[0].guide?.marketingMismatch);
  const detail = baggageSummary(
    { ...offer, baggageGuide: returning },
    { ...quotes, options: [ticket] },
    'returning',
  );
  assert.match(detail.checked, /依票種含 1–2 件免費託運行李，每件 23 kg/);
  assert.equal(
    comparisonBaggage(fareTerms(ticket), 'TWD', undefined, 'returning', guides, ticket).託運行李,
    detail.checked,
  );
  const check = (baggagePrices: string[]) =>
    vendorBaggage({ ...ticket, optionTitle: '標準', baggagePrices }, 'round_trip', guides).at(-1)!
      .hold;
  assert.equal(check([]), '1–2 × 23 kg');
  assert.equal(check(['No checked bags']), '無');
  assert.equal(check(['1st checked bag: 1200']), '另購');
  assert.equal(check(['2 free checked bags 20 kg each']), '2 × 20 kg');
});

it('highlights comparable differences, not missing weights, alternate units or fare-dependent ranges', () => {
  assert.equal(allowanceDiffers(['1 件', '1 × 7 kg']), false);
  assert.equal(allowanceDiffers(['10 kg', '1 × 7 kg']), false);
  assert.equal(allowanceDiffers(['2 × 23 kg', '1–2 × 23 kg', 'N/A']), false);
  assert.equal(allowanceDiffers(['1 件', '2 × 23 kg']), true);
  assert.equal(allowanceDiffers(['1 × 20 kg', '1 × 23 kg']), true);
  assert.equal(allowanceDiffers(['20 kg', '25 kg']), true);
});
