import assert from 'node:assert/strict';
import { it } from 'node:test';
import { quotaLevel } from './quota';

it('shows the share of requests that is left and warns about the last tenth', () => {
  const quota = (remaining?: number, total?: number) =>
    quotaLevel({ id: 'serpapi', label: 'SerpApi', remaining, total });
  assert.deepEqual(quota(770, 1000), { percent: 77, low: false });
  assert.deepEqual(quota(100, 1000), { percent: 10, low: true });
  assert.deepEqual(quota(0, 1000), { percent: 0, low: true });
  assert.deepEqual(quota(1200, 1000), { percent: 100, low: false });
  // An unanswered request is not an empty quota.
  assert.deepEqual(quota(), { percent: 0, low: false });
});
