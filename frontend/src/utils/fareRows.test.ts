import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fareRows } from './fareRows';

it('keeps missing terms distinct from an explicit exclusion and preserves platform order', () => {
  const rows = fareRows([
    { 託運: '不含', 手提: '10 kg', 退票: null, 選位: '免費' },
    { 託運: undefined, 手提: '10 kg', 退票: '', 選位: '付費' },
    { 託運: '1 件', 手提: '10 kg', 退票: '未提供', 選位: '付費' },
  ]);
  assert.deepEqual(rows.map((r) => r.label), ['託運', '手提', '選位']);
  assert.deepEqual(rows[0].values, ['不含', '未提供', '1 件']);
  assert.deepEqual(rows.filter((r) => !r.identical).map((r) => r.label), ['託運', '選位']);
});

it('does not invent data for an empty response or a lone ticket', () => {
  assert.deepEqual(fareRows([]), []);
  assert.deepEqual(fareRows([{ 手提: '不含' }]), [
    { label: '手提', values: ['不含'], identical: true },
  ]);
});
