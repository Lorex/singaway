import assert from 'node:assert/strict';
import { it } from 'node:test';
import { parseSerpApiAccount } from './quota.js';

it('reads the remaining searches of a SerpApi account without passing on private fields', () => {
  const account = {
    api_key: 'secret',
    account_email: 'someone@example.com',
    searches_per_month: 1000,
    extra_credits: 0,
    total_searches_left: 770,
    plan_renewal_date: '2027-01-23',
  };
  assert.deepEqual(parseSerpApiAccount(account), {
    remaining: 770,
    total: 1000,
    renews: '2027-01-23',
  });
  assert.deepEqual(parseSerpApiAccount({ error: 'Invalid API key' }), {});
});
