import assert from 'node:assert/strict';
import { it } from 'node:test';
import { placeParts, regions } from '../data/regions';
import { getAirportNameZh, getCityNameZh } from './format';
import { groupByCity, matchedPart } from './airports';
import { routeLine, tripLines, type Place } from './worldMap';

const airport = (code: string, cityZh: string, countryZh = '中國') => ({
  code, cityZh, countryZh, icao: '', cityEn: '', nameZh: '', nameEn: '',
});

it('names the airport and keeps the city apart from it', () => {
  assert.equal(getAirportNameZh('PVG'), '上海浦東機場');
  assert.equal(getAirportNameZh('sha'), '上海虹橋機場');
  assert.equal(getCityNameZh('PVG'), '上海');
  assert.equal(getAirportNameZh('KHH'), '高雄機場');
  assert.equal(getAirportNameZh('XXX'), 'XXX');
});

it('lists Taoyuan by its own name and keeps Songshan under Taipei', () => {
  const { codes } = regions[0];
  assert.deepEqual(placeParts('TPE', codes), { city: '桃園', airport: '' });
  assert.deepEqual(placeParts('TSA', codes), { city: '台北', airport: '松山' });
});

it('groups airports by city and country and keeps their position in the list', () => {
  const groups = groupByCity([
    airport('PVG', '上海'), airport('SHA', '上海'), airport('MEL', '墨爾本', '澳洲'), airport('MLB', '墨爾本', '美國'),
  ]);
  assert.deepEqual(
    groups.map((g) => g.airports.map((a) => a.airport.code + a.index)),
    [['PVG0', 'SHA1'], ['MEL2'], ['MLB3']],
  );
});

it('finds the matched text regardless of case, accents and 臺', () => {
  assert.deepEqual(matchedPart('上海浦東國際機場', '上海'), [0, 2]);
  assert.deepEqual(matchedPart('臺中國際機場', '台中'), [0, 2]);
  assert.deepEqual(matchedPart('Zürich Airport', 'zurich'), [0, 6]);
  assert.deepEqual(matchedPart('Tokyo Haneda', 'airport haneda'), [6, 12]);
  assert.equal(matchedPart('高雄', 'KHH'), undefined);
});

it('offers only known airports, once each, with distinct labels', () => {
  const codes = regions.flatMap((r) => r.codes);
  assert.equal(new Set(codes).size, codes.length);
  for (const code of codes) assert.notEqual(getAirportNameZh(code), code);
  for (const r of regions) {
    const labels = r.codes.map((c) => Object.values(placeParts(c, r.codes)).join('|'));
    assert.equal(new Set(labels).size, labels.length, r.name);
    assert.deepEqual(r.codes, [...r.main, ...r.others]);
  }
});

it('draws the way out above and the way back below, in either direction', () => {
  const places: Record<string, Place> = { A: { lon: 100, lat: 0 }, B: { lon: 120, lat: 0 } };
  const middle = (points: Place[]) => points[points.length >> 1];
  for (const [origin, destination] of [['A', 'B'], ['B', 'A']]) {
    const legs = [{ origin, destination }, { origin: destination, destination: origin }];
    const [out, back] = tripLines(legs, (code) => places[code]);
    assert.ok(middle(out.points).lat > 1 && middle(back.points).lat < -1);
    assert.ok(Math.abs(out.points[0].lon - places[origin].lon) < 1e-9);
    assert.ok(Math.abs(out.points.at(-1)!.lon - places[destination].lon) < 1e-9);
  }
  const [there, back] = [{ origin: 'A', destination: 'B' }, { origin: 'B', destination: 'A' }];
  const four = tripLines([there, back, there, back], (code) => places[code]);
  assert.equal(new Set(four.map((l) => middle(l.points).lat.toFixed(2))).size, 4);
  assert.deepEqual(tripLines([{ origin: 'A', destination: 'A' }], (code) => places[code]), []);
  assert.deepEqual(tripLines([{ origin: 'A', destination: 'X' }], (code) => places[code]), []);
});

it('follows the great circle and crosses the date line without a jump', () => {
  const line = routeLine({ lon: 121, lat: 25 }, { lon: -118, lat: 34 }, 0);
  assert.ok(Math.abs(line.at(-1)!.lon - 242) < 1e-6);
  assert.ok(line.every((p, i) => !i || Math.abs(p.lon - line[i - 1].lon) < 10));
  assert.ok(Math.max(...line.map((p) => p.lat)) > 44);
  assert.ok(routeLine({ lon: 0, lat: 51 }, { lon: -74, lat: 41 }, 0).at(-1)!.lon < 0);
});
