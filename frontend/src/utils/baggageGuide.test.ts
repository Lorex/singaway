import assert from 'node:assert/strict';
import { it } from 'node:test';
import {
  compactBaggage,
  checkedAllowance,
  eligibleGuide,
  faresWithBags,
  referenceFields,
} from './baggageGuide';
import { fareTerms } from './fareTerms';
import { baggageText } from './baggage';
import type { BaggageGuide, BookingTicket } from '../types/flight';
const ticket: BookingTicket = {
  bookWith: 'OTA',
  price: 500,
  currency: 'TWD',
  isAirline: false,
  baggagePrices: [],
  bookingUrl: null,
  postData: null,
};
const guide: BaggageGuide = {
  carrier: 'BR',
  cabin: 'economy',
  rules: [],
  directOnly: false,
  carryPieces: 1,
  carryKgEach: 7,
  standardKg: 23,
  personalItem: [40, 30, 10],
  linearCm: 158,
};

it('keeps pieces, combined limits and paid add-ons distinct in compact labels', () => {
  const display = compactBaggage(
    '含 1 件隨身行李',
    '含 1 件免費託運行李，每件 23 kg（參考）',
    guide,
  );
  assert.equal(display.hand, '1 × 7 kg');
  assert.equal(display.hold, '1 × 23 kg');
  assert.equal(display.reference, true);
  assert.equal(compactBaggage('', '託運總重 15 kg').hold, '15 kg');
  assert.equal(compactBaggage('', '含 2 件免費託運行李，總重 30 kg（參考）').hold, '2 件共 30 kg');
  assert.equal(compactBaggage('', '第 1 件託運行李（20 kg） 另付 TWD 900').hold, '另購');
  assert.equal(compactBaggage('不含隨身行李', '不含託運行李', guide).hand, '無');
  assert.equal(compactBaggage('含 1 件隨身行李 8 kg', '', guide).hand, '1 × 8 kg');
  assert.equal(compactBaggage('', '').hold, 'N/A');
  assert.equal(referenceFields(guide).personal, '40 × 30 × 10 cm');
});

it('does not substitute a total weight or conflicting limit for an individual bag', () => {
  const terms = fareTerms({ ...ticket, baggagePrices: ['1st checked bag free'] });
  const a = { family: 'A', pieces: 1, kgEach: 20, totalKg: null };
  for (const rules of [
    [a, { ...a, family: 'B', kgEach: 32 }],
    [{ ...a, kgEach: null, totalKg: 30 }],
  ]) {
    assert.equal(checkedAllowance(terms, { ...guide, rules }, ticket).weight, '');
  }
  assert.equal(eligibleGuide({ ...guide, directOnly: true }, ticket), undefined);
  assert.equal(eligibleGuide(guide, { ...ticket, marketedAs: ['CX 123'] }), undefined);
});

it('shows a verified minimum only for a complete fare family set and defers to explicit seller terms', () => {
  const verifiedFamilies = ['特惠', '基本', '標準', '靈活'];
  const ci = {
    ...guide,
    verifiedFamilies,
    carrier: 'CI',
    flightNumbers: ['CI123'],
    rules: verifiedFamilies.map((family, i) => ({
      family,
      pieces: i < 2 ? 1 : 2,
      kgEach: 23,
      totalKg: null,
    })),
  };
  const quote = { ...ticket, marketedAs: ['NU 302', 'CI 123'], baggagePrices: ['1 free carry-on'] };
  const lookup = (extra: string[] = [], optionTitle?: string, g = ci) => {
    const terms = fareTerms({ ...quote, baggagePrices: [...quote.baggagePrices, ...extra] });
    const data = checkedAllowance(terms, g, { ...quote, optionTitle });
    return compactBaggage('含 1 件隨身行李', baggageText(data.checked, quote.currency), g).hold;
  };
  assert.equal(lookup(), '至少 1 × 23 kg');
  assert.equal(lookup([], '標準'), '2 × 23 kg');
  assert.equal(lookup(['1st checked bag free']), '1 × 23 kg');
  assert.equal(lookup(['No free checked bags']), '無');
  assert.equal(lookup(['1st checked bag: 100']), '另購');
  assert.equal(lookup([], undefined, { ...ci, rules: ci.rules.slice(1) }), 'N/A');
  assert.equal(
    lookup([], undefined, { ...ci, rules: ci.rules.map((r, i) => (i ? r : { ...r, pieces: 0 })) }),
    '無',
  );
});

it('states no checked bag when the lowest fare has none, and names the fares that include one', () => {
  const rule = (family: string, pieces: number, kgEach: number | null) => ({
    family,
    pieces,
    kgEach,
    totalKg: null,
  });
  const uo = {
    ...guide,
    carrier: 'UO',
    rules: [
      rule('Ultra Lite', 0, null),
      rule('輕便飛', 0, null),
      rule('Essential', 1, 20),
      rule('隨心飛', 1, 20),
      rule('Max', 1, 32),
      rule('無憂飛', 1, 32),
    ],
  };
  const lookup = (g: BaggageGuide, baggagePrices: string[] = [], optionTitle?: string) =>
    checkedAllowance(fareTerms({ ...ticket, baggagePrices }), g, { ...ticket, optionTitle }).checked;
  const unknown = lookup(uo);
  assert.equal(compactBaggage('', unknown, uo).hold, '無');
  assert.equal(faresWithBags(unknown, uo), '隨心飛含 1 × 20 kg，無憂飛含 1 × 32 kg');
  // A named fare or the seller's own terms decide on their own.
  assert.equal(compactBaggage('', lookup(uo, [], 'Essential'), uo).hold, '1 × 20 kg');
  assert.equal(faresWithBags(lookup(uo, [], 'Ultra Lite'), uo), '');
  const seller = baggageText(lookup(uo, ['1st checked bag free']), 'TWD');
  assert.equal(compactBaggage('', seller, uo).hold, '1 件');
  // Nothing published is still unknown.
  assert.equal(compactBaggage('', lookup({ ...uo, rules: [] })).hold, 'N/A');
  const promo = { ...uo, rules: uo.rules.slice(0, 1) };
  assert.equal(faresWithBags(lookup(promo), promo), '其他票種請核對票面');
});
