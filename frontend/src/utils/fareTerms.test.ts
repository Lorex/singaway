import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fareTerms } from './fareTerms';

it('distinguishes baggage weights from prices and a paid service from a known fee', () => {
  const terms = fareTerms({
    currency: 'TWD',
    baggagePrices: ['1 free carry-on', '1st checked bag up to 23 kg free'],
    extensions: [
      'Seat selection for a fee',
      'No refunds',
      'Ticket changes for a fee',
      'Standard seat',
      'Carbon emissions estimate: 47 kg',
    ],
  });
  assert.equal(terms.weight, '23 kg');
  assert.equal(terms.bagFee, '免費');
  assert.equal(terms.seatFee, '');
  assert.equal(terms.seat, 'Seat selection for a fee');
  assert.equal(terms.refund, 'No refunds');
  assert.equal(terms.change, 'Ticket changes for a fee');
  assert.equal(terms.other, 'Standard seat');
});

it('keeps numeric prices, ranges and explicit currencies distinct', () => {
  const terms = fareTerms({
    currency: 'USD',
    baggagePrices: ['1st checked bag: 99-187'],
    extensions: ['選位費：NT$350', '改票另計', '託運限重 20 公斤', '選位費：NT$350'],
  });
  assert.equal(terms.weight, '20 公斤');
  assert.equal(terms.bagFee, 'USD 99-187');
  assert.equal(terms.seatFee, 'NT$350');
  assert.equal(terms.seat, '選位費：NT$350');
});

it('never treats missing, ambiguous, or excluded allowances as free', () => {
  for (const text of [
    '不含託運行李',
    'Checked bag not included',
    '託運行李件數：1',
    '手提 7 kg 免費，託運行李另計',
    '',
  ]) {
    const terms = fareTerms({ currency: 'TWD', baggagePrices: [text] });
    assert.equal(terms.bagFee, '');
    assert.equal(terms.weight, '');
    assert.equal(terms.seatFee, '');
  }
});
