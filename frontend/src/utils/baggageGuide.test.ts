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
    '含 1 件免費託運行李，每件 23 kg',
    guide,
  );
  assert.equal(display.hand, '1 × 7 kg');
  assert.equal(display.hold, '1 × 23 kg');
  assert.equal(compactBaggage('', '託運總重 15 kg').hold, '15 kg');
  assert.equal(compactBaggage('', '含 2 件免費託運行李，總重 30 kg').hold, '2 件共 30 kg');
  assert.equal(compactBaggage('', '第 1 件託運行李（20 kg） 另付 TWD 900').hold, '需加購');
  assert.equal(compactBaggage('不含隨身行李', '不含託運行李', guide).hand, '不含');
  assert.equal(compactBaggage('含 1 件隨身行李 8 kg', '', guide).hand, '1 × 8 kg');
  assert.equal(compactBaggage('', '').hold, '未提供');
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

it('shows the range of a cabin only for a complete fare family set and defers to explicit seller terms', () => {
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
  assert.equal(lookup(), '1–2 × 23 kg');
  assert.equal(lookup([], '標準'), '2 × 23 kg');
  assert.equal(lookup(['1st checked bag free']), '1 × 23 kg');
  assert.equal(lookup(['No free checked bags']), '不含');
  assert.equal(lookup(['1st checked bag: 100']), '需加購');
  assert.equal(lookup([], undefined, { ...ci, rules: ci.rules.slice(1) }), '未提供');
  const zero = ci.rules.map((r, i) => (i ? r : { ...r, pieces: 0, kgEach: null! }));
  assert.equal(lookup([], undefined, { ...ci, rules: zero }), '不含');
});

it('answers by cabin alone for uniform, pooled, booking-class and mixed allowances', () => {
  const hold = (rules: BaggageGuide['rules'], optionTitle?: string) => {
    const g = { ...guide, rules, verifiedFamilies: rules.map((r) => r.family) };
    const terms = fareTerms(ticket);
    return compactBaggage('', checkedAllowance(terms, g, { ...ticket, optionTitle }).checked, g).hold;
  };
  const rule = (family: string, pieces: number | null, kgEach: number | null, totalKg: number | null) => ({
    family,
    pieces,
    kgEach,
    totalKg,
  });
  assert.equal(hold([rule('A', 2, 23, null), rule('B', 2, 23, null)]), '2 × 23 kg');
  assert.equal(hold([rule('A', null, null, 20), rule('B', null, null, 30)]), '20–30 kg');
  assert.equal(hold([rule('A', 0, null, null), rule('B', null, null, 20)]), '不含');
  assert.equal(hold([rule('A', 0, null, null), rule('B', 0, null, null)]), '不含');
  assert.equal(hold([rule('A', 1, 23, null), rule('B', 2, 32, null)]), '1–2 件');
  assert.equal(hold([rule('A', 1, 23, null), rule('B', null, null, 30)]), '未提供');
  const classes = [
    { ...rule('Y', 2, 23, null), rbd: true },
    { ...rule('V', 1, 23, null), rbd: true },
  ];
  // "Y" is a booking class here, so a seller's fare called Y must not select it.
  assert.equal(hold(classes, 'Y'), '1–2 × 23 kg');
});

it('selects cabin baggage by fare name and otherwise keeps only the shared limits', () => {
  const g: BaggageGuide = {
    ...guide,
    carryPieces: undefined,
    carryRules: [
      { family: 'Basic', carryPieces: 0, personalPieces: 1 },
      { family: 'Plus', carryPieces: 1, carryKgEach: 10, personalPieces: 1 },
    ],
  };
  assert.equal(eligibleGuide(g, { ...ticket, optionTitle: 'Economy Basic' })?.carryPieces, 0);
  assert.equal(eligibleGuide(g, { ...ticket, optionTitle: 'Plus' })?.carryKgEach, 10);
  assert.equal(eligibleGuide(g, { ...ticket, optionTitle: 'Other' })?.carryPieces, undefined);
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
  assert.equal(compactBaggage('', unknown, uo).hold, '不含');
  assert.deepEqual(faresWithBags(unknown, uo), [
    { name: '隨心飛', allowance: '1 × 20 kg' }, { name: '無憂飛', allowance: '1 × 32 kg' },
  ]);
  // A named fare or the seller's own terms decide on their own.
  assert.equal(compactBaggage('', lookup(uo, [], 'Essential'), uo).hold, '1 × 20 kg');
  assert.deepEqual(faresWithBags(lookup(uo, [], 'Ultra Lite'), uo), []);
  const seller = baggageText(lookup(uo, ['1st checked bag free']), 'TWD');
  assert.equal(compactBaggage('', seller, uo).hold, '1 件');
  // Nothing published is still unknown.
  assert.equal(compactBaggage('', lookup({ ...uo, rules: [] })).hold, '未提供');
  const promo = { ...uo, rules: uo.rules.slice(0, 1) };
  assert.deepEqual(faresWithBags(lookup(promo), promo), [{ name: '其他票種請核對票面' }]);
  // With one name for each fare known, its translations are left out.
  const named = { ...uo, verifiedFamilies: ['Ultra Lite', 'Essential', 'Max'] };
  assert.deepEqual(faresWithBags(unknown, named), [
    { name: 'Essential', allowance: '1 × 20 kg' }, { name: 'Max', allowance: '1 × 32 kg' },
  ]);
  const classes = { ...uo, rules: [uo.rules[0], { ...rule('RBD Y/B', 1, 23), rbd: true }] };
  assert.deepEqual(faresWithBags(lookup(classes), classes), [{ name: '訂位艙等 Y/B', allowance: '1 × 23 kg' }]);
});
