import assert from 'node:assert/strict';
import { it } from 'node:test';
import { policyKey } from './specialBaggage';

it('merges only identical policies including fees, eligibility, sources and effective dates', () => {
  const rule = { category: 'infant', title: '嬰兒車', text: '可託運', source: 'site', fee: '100' };
  const policy = { carrier: 'CI', policy: 'A', notes: '', rules: [rule, { ...rule, title: '推車' }] };
  const key = policyKey(policy);
  assert.equal(key, policyKey({ ...policy, rules: policy.rules.slice().reverse() }));
  assert.notEqual(key, policyKey({ ...policy, carrier: 'BR' }));
  for (const change of [{ text: '限重' }, { families: ['Light'] }, { fee: '200' },
    { effectiveFrom: '2026-12-01' }, { source: 'other' }]) {
    assert.notEqual(key, policyKey({ ...policy, rules: [{ ...rule, ...change }, policy.rules[1]] }));
  }
});
