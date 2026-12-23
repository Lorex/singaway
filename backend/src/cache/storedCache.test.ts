import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { openStoredCache } from './storedCache.js';

it('keeps answers across a restart until they expire', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'singaway-cache-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const filename = join(dir, 'cache.sqlite');
  const start = Date.now();
  const first = openStoredCache(900, filename);
  first.set('a', { offers: ['成田'] }, start);
  first.close();

  const second = openStoredCache(900, filename);
  assert.deepEqual(second.get('a', start + 899_000), { offers: ['成田'] });
  assert.equal(second.get('a', start + 900_000), undefined);
  assert.equal(second.get('b', start), undefined);
  assert.equal(second.stats().size, 1);
  // Writing removes what has expired.
  second.set('b', 1, start + 900_000);
  assert.equal(second.get('a', start), undefined);
  assert.deepEqual([second.stats().hits, second.stats().misses], [1, 3]);
  second.close();
});

it('searches again when the database cannot be opened', (t) => {
  t.mock.method(console, 'warn', () => {});
  const broken = openStoredCache(900, join(tmpdir(), 'singaway-none', 'missing', 'cache.sqlite'));
  broken.set('a', 1);
  assert.equal(broken.get('a'), undefined);
  assert.equal(broken.stats().size, 0);
});
