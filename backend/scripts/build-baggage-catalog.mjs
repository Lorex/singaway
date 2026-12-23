// Lists the collected airlines in docs/baggage-catalog.md. Run it after a change in data/airlines.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { regions } from './baggage-schema.mjs';

const at = (path) => new URL(path, import.meta.url);
const airlines = readdirSync(at('../data/airlines/'))
  .sort()
  .map((file) => JSON.parse(readFileSync(at('../data/airlines/' + file), 'utf8')));

const places = (...names) => names.flatMap((name) => regions[name]);
// The first match counts, so the wide regions come last.
const areas = [
  ['東亞', places('@NORTHEAST_ASIA')],
  ['東南亞', places('@SOUTHEAST_ASIA')],
  ['南亞與中亞', places('@SOUTH_ASIA', '@CENTRAL_ASIA', '@CAUCASUS')],
  ['中東', places('@MIDDLE_EAST')],
  ['歐洲', places('@EUROPE')],
  ['北美洲', [...places('@US_CANADA'), 'GL', 'PM']],
  ['中南美洲與加勒比海', [...places('@CENTRAL_AMERICA', '@CARIBBEAN', '@SOUTH_AMERICA'), 'MX']],
  ['大洋洲', places('@AUSTRALIA_NZ', '@PACIFIC_ISLANDS')],
  ['非洲', places('@NORTH_AFRICA', '@SUB_SAHARAN_AFRICA')],
];
const area = ({ country }) => areas.find(([, codes]) => codes.includes(country))[0];
const statuses = {
  active: '',
  ceased: '已停業',
  suspended: '停飛中',
  charter: '只有包機',
  merged: '已併入他社',
  unknown: '營運狀態不明',
};
const cabins = { economy: '經濟', premium_economy: '豪經', business: '商務', first: '頭等' };
const cell = (text) => text.replaceAll('|', '\\|');

function row(a) {
  const notes = [statuses[a.status], a.follows && '適用 ' + a.follows + ' 的規則'].filter(Boolean);
  const known = Object.keys(cabins).filter((c) => a.checked.some((r) => r.cabin === c));
  return [
    a.iata,
    `[${cell(a.name)}](<${a.sources[0]}>)`,
    known.map((c) => cabins[c]).join('、') || (a.follows || a.status !== 'active' ? '—' : '待確認'),
    a.checked.length || '—',
    a.carry.length || '—',
    a.special.length || '—',
    notes.join('。') || '—',
  ];
}
const sum = (key) => airlines.reduce((n, a) => n + a[key].length, 0).toLocaleString('en-US');
const active = airlines.filter((a) => a.status === 'active');
const covered = active.filter((a) => a.checked.length || a.follows);
const checkedOn = airlines.map((a) => a.checkedOn).sort().at(-1);

const lines = [
  '# 航空公司行李清單',
  '',
  `截至 ${checkedOn}，已收錄 ${airlines.length} 個航空公司代碼，其中 ${active.length} 家有定期客運，${covered.length} 家查得到免費託運規則。共 ${sum('checked')} 條託運、${sum('carry')} 條手提和 ${sum('special')} 條特殊規則。`,
  '',
  '每條規則可能涵蓋多條航線、票種或不同語言的名稱。「待確認」表示官網沒有公布或無法讀取，不代表沒有免費行李。點航空公司名稱可查看主要來源，每條規則的來源、原文和未確認事項見 [airlines](../backend/data/airlines) 內的同名檔案。',
  '',
  '另見[艙等與票規](fare-rules.md)與[查表方式](SPEC.md#行李對照表)。本表由 [build-baggage-catalog.mjs](../backend/scripts/build-baggage-catalog.mjs) 產生。',
];
for (const [name] of areas) {
  const list = airlines.filter((a) => area(a) === name);
  if (!list.length) continue;
  lines.push(
    '',
    '## ' + name,
    '',
    '| 代碼 | 航空公司 | 託運艙等 | 託運 | 手提 | 特殊 | 備註 |',
    '| --- | --- | --- | ---: | ---: | ---: | --- |',
    ...list.map((a) => '| ' + row(a).join(' | ') + ' |'),
  );
}
writeFileSync(at('../../docs/baggage-catalog.md'), lines.join('\n') + '\n');
console.log(`已列出 ${airlines.length} 個航空公司代碼。`);
