import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import { airportPositions, findAirport, searchAirports } from './airports.js';

const first = (query: string) => searchAirports(query)[0]?.code;

it('finds an airport by IATA, ICAO, Chinese or English', () => {
  for (const query of ['高雄', 'Kaohsiung', 'KHH', 'RCKH', 'khh', 'rckh', ' ＫＨＨ ', '高雄 KHH', '高雄國際機場'])
    assert.equal(first(query), 'KHH', query);
  const airports = {
    CYI: ['嘉義', 'Chiayi', 'RCKU'],
    MYJ: ['Matsuyama', 'RJOM'],
    CEB: ['宿霧', 'Cebu', 'RPVM'],
    MUC: ['慕尼黑', 'Munich', 'München', 'EDDM'],
    GRU: ['聖保羅', 'São Paulo', 'sao paulo', 'SBGR'],
    CPH: ['哥本哈根', 'Copenhagen', 'EKCH'],
    SGN: ['胡志明市', 'Ho Chi Minh', 'hochiminh', 'Saigon', '西貢', 'VVTS'],
    MXP: ['Malpensa', 'LIMC'],
  };
  for (const [code, queries] of Object.entries(airports))
    for (const query of queries) assert.equal(first(query), code, query);
});

it('treats 臺 as 台, lists every airport of a city and ranks better matches first', () => {
  const codes = (query: string) => searchAirports(query, 20).map((a) => a.code);
  assert.deepEqual(codes('臺北'), codes('台北'));
  assert.deepEqual(codes('東京').slice(0, 2), ['NRT', 'HND']);
  assert.ok(['LHR', 'LGW', 'STN', 'LTN', 'LCY'].every((code) => codes('倫敦').includes(code)));
  assert.deepEqual(codes('松山').slice(0, 3), ['TSA', 'TPE', 'MYJ']);
  assert.equal(codes('羽田')[0], 'HND');
  assert.ok(codes('夏威夷').includes('OGG'));
  assert.ok(['KHH', 'HUN', 'MZG'].every((code) => codes('台灣').includes(code)));
  assert.equal(codes('').length, 20);
  assert.equal(codes('')[0], 'TPE');
  assert.deepEqual(codes('zzzzzz'), []);
  assert.equal(findAirport('khh')?.icao, 'RCKH');
  // Names follow Taiwanese usage.
  assert.deepEqual(
    ['SYD', 'AUH', 'ADL', 'ICN'].map((code) => findAirport(code)!).map((a) => a.cityZh + a.countryZh),
    ['雪梨澳洲', '阿布達比阿聯', '阿得雷德澳洲', '首爾韓國'],
  );
});

it('keeps the airports of a city together and drops partial matches after a complete code', () => {
  const codes = (query: string) => searchAirports(query, 20).map((a) => a.code);
  assert.deepEqual(codes('上海').slice(0, 2).sort(), ['PVG', 'SHA']);
  assert.deepEqual(codes('SHA').slice(0, 2), ['SHA', 'PVG']);
  assert.deepEqual(codes('ZSPD'), ['PVG', 'SHA']);
  assert.deepEqual(codes('KHH'), ['KHH']);
  assert.equal(codes('上海浦東機場')[0], 'PVG');
  assert.ok(codes('BAR').includes('BCN'));
  const cities = searchAirports('日本', 20).map((a) => a.cityZh);
  assert.ok(cities.every((city, i) => i === 0 || city === cities[i - 1] || !cities.slice(0, i).includes(city)));
});

it('has unique codes and the same city names as the frontend', () => {
  const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const rows: string[][] = read('../../data/airports.json');
  const icao = rows.map((r) => r[1]).filter(Boolean);
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length);
  assert.equal(new Set(icao).size, icao.length);
  assert.ok(rows.every((r) => /^[A-Z]{3}$/.test(r[0]) && /^([A-Z]{4})?$/.test(r[1]) && r[3] && r[5]));
  const short = (r: string[]) => (r[10] === r[3] + '機場' ? r[3] : r[3] + '|' + r[10]);
  assert.deepEqual(
    read('../../../frontend/src/data/airportNames.json'),
    Object.fromEntries(rows.map((r) => [r[0], short(r)])),
  );
  // Two airports must never look the same once chosen.
  assert.equal(new Set(rows.map((r) => r[10])).size, rows.length);
  assert.equal(airportPositions.length, rows.length);
  assert.ok(airportPositions.every((a) => Math.abs(a.lat) <= 90 && Math.abs(a.lon) <= 180));
});
