import { areas, type Area } from '../data/areas';
import countryAirports from '../data/countryAirports.json';
import { getAirportNameZh } from './format';

/** A place in the form is an airport code, or the id of an area such as @JP. */
const byId = new Map(areas.map((area) => [area.id, area]));

export const findArea = (place: string): Area | undefined => byId.get(place);
export const isArea = (place: string) => place.startsWith('@');
export const placeName = (place: string) => findArea(place)?.name ?? getAirportNameZh(place);
export const placeCodes = (place: string) => findArea(place)?.codes ?? [place];
/** 成田、羽田 rather than 東京成田機場 where the city is known already. */
export const shortAirport = (code: string) => getAirportNameZh(code).replace(/\s*機場/, '');

const countries: Record<string, string[]> = countryAirports;
const countryByCode = new Map(
  Object.entries(countries).flatMap(([id, [, , large, small]]) =>
    `${large} ${small}`.split(' ').map((code) => [code, id] as const),
  ),
);
/** The two-letter code of the country of an airport. */
export const countryOf = (code: string) => countryByCode.get(code) ?? '';

/** 熊本、鹿兒島 等 36 座機場, or every name when there are few. */
export function areaDetail({ codes }: Area, shown = 4) {
  const names = codes.slice(0, codes.length > shown + 1 ? shown : codes.length).map(shortAirport);
  return names.join('、') + (names.length < codes.length ? ` 等 ${codes.length} 座機場` : '');
}

const cities = new Map(areas.filter((a) => a.id.startsWith('@city-'))
  .flatMap((a) => a.codes.map((code) => [code, a.id] as const)));
export const cityOf = (code: string) => cities.get(code) ?? code;
export const canFly = (from: string, to: string) => cityOf(from) !== cityOf(to);

/** Keep shared airports on both sides. Only pairs, never entire countries, are excluded. */
export function routeCodes(origin: string, destination: string) {
  let from = placeCodes(origin);
  let to = placeCodes(destination);
  // These fly within Taiwan only, and would double the searches from there.
  const abroad = (codes: string[], other: string[]) => {
    if (codes.length < 2 || other.some((code) => countryOf(code) === 'TW')) return codes;
    const useful = codes.filter((code) => !['TTT', 'KNH', 'LZN', 'MFK'].includes(code));
    return useful.length ? useful : codes;
  };
  [from, to] = [abroad(from, to), abroad(to, from)];
  if (from.some((a) => to.some((b) => canFly(a, b)))) return { from, to };
}

export function routeProblem(origin: string, destination: string) {
  if (routeCodes(origin, destination)) return;
  if (origin === destination && !isArea(origin))
    return '出發地和目的地是同一座機場，請更換其中一個。';
  const names = origin === destination ? placeName(origin) + '的機場' :
    placeName(origin) + '和' + placeName(destination);
  return names + '都在同一座城市，請更換其中一個。';
}

export function mainAirports({ origin, destination }: { origin: string; destination: string }) {
  const { from, to } = routeCodes(origin, destination) ??
    { from: placeCodes(origin), to: placeCodes(destination) };
  for (const a of from) {
    const b = to.find((code) => canFly(a, code));
    if (b) return { origin: a, destination: b };
  }
  return { origin: from[0], destination: to[0] };
}

const plain = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replaceAll('臺', '台')
    .replace(/[^\p{L}\p{N}]+/gu, '');
const ending = /(所有機場|各機場|任何地方|任一機場|整個|全部|全區|全境|整區|各地|各國|國家|地區|附近|周邊|一帶)$/;
const searchable = areas.map((area) => ({ area, names: [area.name, ...area.names].map(plain) }));

/** Areas by Chinese or English name, the best match first. 「日本全部」 and 「關西地區」 work too. */
export function searchAreas(text: string, limit = 5): Area[] {
  const whole = plain(text);
  const score = (names: string[], query: string) => {
    const han = /\p{Script=Han}/u.test(query);
    if (query.length < (han ? 1 : 2)) return;
    if (names.includes(query)) return 0;
    if (names.some((n) => n.startsWith(query))) return 2;
    if (query.length > (han ? 1 : 3) && names.some((n) => n.includes(query))) return 3;
  };
  return searchable
    .flatMap(({ area, names }) => {
      const short = whole.replace(ending, '');
      const fit = score(names, whole) ?? (short === whole ? undefined : score(names, short));
      return fit === undefined ? [] : [{ area, fit }];
    })
    .sort((a, b) => a.fit - b.fit)
    .slice(0, limit)
    .map(({ area }) => area);
}
