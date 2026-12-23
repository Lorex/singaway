import type { Airport } from '../types/flight';

/** Airports under their city, in the order given. Each keeps its place in the full list. */
export function groupByCity(airports: Airport[]) {
  const cities = new Map<
    string,
    { key: string; cityZh: string; countryZh: string; airports: { airport: Airport; index: number }[] }
  >();
  airports.forEach((airport, index) => {
    const { cityZh, countryZh } = airport;
    const key = countryZh + cityZh;
    if (!cities.has(key)) cities.set(key, { key, cityZh, countryZh, airports: [] });
    cities.get(key)!.airports.push({ airport, index });
  });
  return [...cities.values()];
}

/** Compare letter by letter without case or accents, so that positions stay the same. */
const letters = (text: string) =>
  Array.from(text, (c) => (c === '臺' ? '台' : c.normalize('NFKD')[0].toLowerCase())).join('');

/** Where the search text appears: the whole of it, or else its first word that does. */
export function matchedPart(text: string, query: string): [number, number] | undefined {
  const target = letters(text);
  for (const part of [query, ...query.split(/\s+/)].map((q) => letters(q.trim()))) {
    const from = part ? target.indexOf(part) : -1;
    if (from >= 0) return [from, from + part.length];
  }
}
