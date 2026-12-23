/**
 * Write the airports of every country for area searches: npx tsx scripts/build-areas.ts
 * Run it again whenever airports.json or the well-known airports in regions.ts change.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { airportPositions } from '../src/data/airports.js';
import { regions } from '../../frontend/src/data/regions.js';

const rows: string[][] = JSON.parse(readFileSync(new URL('../data/airports.json', import.meta.url), 'utf8'));
const countryOf = new Map(rows.map(([code, , country]) => [code, country]));
const main = new Set(regions.flatMap((r) => r.main));
const others = new Set(regions.flatMap((r) => r.others));
const english = new Intl.DisplayNames('en', { type: 'region' });

const countries = new Map<string, { zh: string; airports: { code: string; rank: number }[] }>();
for (const { code, countryZh, size } of airportPositions) {
  const rank = main.has(code) ? 0 : others.has(code) ? 1 : size === 3 ? 2 : size === 2 ? 3 : 4;
  const id = countryOf.get(code)!;
  if (!countries.has(id)) countries.set(id, { zh: countryZh, airports: [] });
  countries.get(id)!.airports.push({ code, rank });
}
const lines = [...countries]
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .flatMap(([id, { zh, airports }]) => {
    // Small airports only fill up the first search of a country that has few large ones.
    const codes = airports.sort((a, b) => a.rank - b.rank).map((a) => a.code);
    const large = airports.filter((a, i) => a.rank < 3 || i < 7).length;
    const fields = [zh, english.of(id), codes.slice(0, large).join(' '), codes.slice(large).join(' ')];
    return [`"${id}":${JSON.stringify(fields)}`];
  });
writeFileSync(
  new URL('../../frontend/src/data/countryAirports.json', import.meta.url),
  '{\n' + lines.join(',\n') + '\n}\n',
);
console.log(lines.length + ' countries');
