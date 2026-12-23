import { readFileSync } from 'node:fs';

export interface Airport {
  code: string;
  icao: string;
  cityZh: string;
  cityEn: string;
  nameZh: string;
  nameEn: string;
  countryZh: string;
}

/**
 * IATA, ICAO, country, city and airport names in Chinese and English, size 1 to 3, latitude,
 * longitude, short Chinese name, other names.
 */
type Row = [
  ...[string, string, string, string, string, string, string],
  ...[number, number, number],
  string,
  string?,
];

/** The first are suggested before typing. All come first among equally good matches. */
const popular = (
  'TPE TSA KHH RMQ NRT HND KIX FUK CTS OKA NGO SDJ ICN GMP PUS CJU HKG MFM PVG PEK ' +
  'CAN SIN BKK DMK CNX KUL SGN HAN DAD MNL DPS CGK LAX SFO SEA JFK ORD YVR YYZ LHR ' +
  'CDG FRA AMS FCO ZRH VIE BCN SYD MEL BNE AKL DXB IST HUN CYI MZG KNH TTT TNN ITM ' +
  'UKB KMJ KOJ HIJ OKJ TAK KMQ ISG AOJ HKD MYJ TAE CJJ SHA PKX SZX CTU TFU XMN HGH ' +
  'NKG CKG WUH XIY TAO HKT USM KBV CXR PQC HPH CEB CRK KLO PPS ILO PEN BKI JHB LGK ' +
  'KCH KTI SAI VTE LPQ RGN BWN SUB YIA EWR IAD BOS ATL DFW IAH DEN MIA LAS SAN PHX ' +
  'MSP DTW HNL OGG YUL YYC MEX CUN GRU GIG EZE SCL LIM BOG LGW MAN EDI DUB ORY NCE ' +
  'MUC BER DUS HAM BRU MAD LIS OPO MXP VCE NAP ATH GVA CPH ARN OSL HEL KEF PRG BUD ' +
  'WAW SVO SAW DOH AUH DEL BOM BLR CMB MLE KTM UBN CAI JNB CPT NBO ADD PER ADL OOL ' +
  'CNS CHC WLG ZQN GUM ROR SPN NAN PPT'
).split(' ');

const countryNames = {
  zh: new Intl.DisplayNames('zh-TW', { type: 'region' }),
  en: new Intl.DisplayNames('en', { type: 'region' }),
};
/** Short names from the Ministry of Foreign Affairs list where Node's own differ. */
const shortCountries: Record<string, string> = {
  AE: '阿聯',
  AG: '安地卡',
  AU: '澳洲',
  BA: '波士尼亞',
  CD: '民主剛果',
  CF: '中非',
  CG: '剛果',
  DO: '多明尼加',
  HK: '香港',
  KP: '北韓',
  KR: '韓國',
  MO: '澳門',
  NR: '諾埃羅',
  NU: '紐埃',
  SA: '沙烏地阿拉伯',
  SB: '索羅門',
  ST: '聖多美',
  TT: '千里達',
};

/** Ignore case, accents, width and punctuation, and treat 臺 as 台. */
function plain(text: string) {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[臺øłđıæß]/g, (c) => ({ 臺: '台', ø: 'o', ł: 'l', đ: 'd', ı: 'i', æ: 'ae', ß: 'ss' })[c]!)
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
const joined = (text: string) => text.replaceAll(' ', '');

const rows: Row[] = JSON.parse(readFileSync(new URL('../../data/airports.json', import.meta.url), 'utf8'));
const entries = rows
  .map(([code, icao, country, cityZh, cityEn, nameZh, nameEn, size, lat, lon, label, other = '']) => {
    const countryZh = shortCountries[country] ?? countryNames.zh.of(country) ?? country;
    const airport: Airport = { code, icao, cityZh, cityEn, nameZh, nameEn, countryZh };
    const cities = [cityZh, cityEn, ...other.split('|')].filter(Boolean).map(plain);
    const countries = [countryZh, countryNames.zh.of(country) ?? '', countryNames.en.of(country) ?? ''].map(plain);
    const names = [nameZh, nameEn, label].map(plain);
    const rank = popular.indexOf(code);
    return {
      airport,
      place: country + cityZh,
      position: { code, lat, lon, countryZh, size },
      cities,
      countries,
      names,
      codes: [code.toLowerCase(), icao.toLowerCase()],
      all: [code.toLowerCase(), icao.toLowerCase(), ...cities, ...names, ...countries].map((t) => ' ' + t),
      order: rank < 0 ? popular.length + 3 - size : rank,
    };
  })
  .sort((a, b) => a.order - b.order);
type Entry = (typeof entries)[number];

/** How well an airport fits, from 0 for its own code. Undefined when it does not match. */
function score({ codes: [iata, icao], cities, names, countries, all }: Entry, query: string) {
  const q = joined(query);
  const starts = (text: string) => joined(text).startsWith(q);
  if (iata === q) return 0;
  if (icao === q) return 1;
  if (cities.some((c) => joined(c) === q)) return 2;
  if (iata.startsWith(q) || cities.some(starts)) return 3;
  if (q.length > 1 && icao.startsWith(q)) return 4;
  if (countries.some((c) => joined(c) === q)) return 4;
  if (names.some((n) => (' ' + n).includes(' ' + query))) return 5;
  // Chinese has no spaces between words. Short Latin fragments would match almost anything.
  const loose = /\p{Script=Han}/u.test(q) || q.length > 2;
  if (loose && [...cities, ...names, ...countries].some((t) => joined(t).includes(q))) return 6;
  const words = query.split(' ');
  if (words.length > 1 && words.every((w) => all.some((t) => t.includes(/\p{Script=Han}/u.test(w) ? w : ' ' + w))))
    return 7;
}

/**
 * Search by IATA or ICAO code, or by city, airport and country name in Chinese or English.
 * Airports of one city are listed together, the best match first.
 */
export function searchAirports(text: string, limit = 10): Airport[] {
  const query = plain(text);
  if (!query) return entries.slice(0, limit).map((e) => e.airport);
  const matches = entries
    .flatMap((entry) => {
      const fit = score(entry, query);
      return fit === undefined ? [] : [{ fit, entry }];
    })
    .sort((a, b) => a.fit - b.fit);
  // After a complete code, partial matches elsewhere are noise. A city that starts with it is not.
  const exact = matches[0]?.fit < 2;
  const found = new Set<Entry>();
  for (const { fit, entry } of matches) {
    if (found.size >= limit || (exact && fit > 3)) break;
    if (found.has(entry)) continue;
    const { place } = entry;
    for (const match of matches) if (match.entry.place === place) found.add(match.entry);
    for (const other of entries) if (other.place === place) found.add(other);
  }
  return [...found].slice(0, limit).map((entry) => entry.airport);
}

/** Every airport with its position, the best known first. */
export const airportPositions = entries.map((e) => e.position);

export function findAirport(code: string): Airport | undefined {
  const upper = code.trim().toUpperCase();
  return entries.find((e) => e.airport.code === upper)?.airport;
}
