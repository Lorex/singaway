import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import type { FlightOffer, FlightSegment } from './providers/types.js';

const plain = (name: string) =>
  name.toLowerCase().replace(/\b(airlines?|airways)\b/g, '').replace(/[^a-z0-9]/g, '');

export function openAirlineTypes(
  filename = fileURLToPath(new URL('../data/singaway.sqlite', import.meta.url)),
) {
  const db = new Database(filename, { readonly: true });
  const rows = db
    .prepare<[], { iata: string; name_en: string }>(
      'SELECT iata, name_en FROM airline_types WHERE low_cost = 1',
    )
    .all();
  db.close();
  const codes = new Set(rows.map((row) => row.iata));
  const names = new Set(rows.map((row) => plain(row.name_en)));

  /** A codeshare counts when a low-cost airline provides the plane, as in "Scoot for Singapore Airlines". */
  const isLowCost = ({ flightNumber, operatedBy }: FlightSegment) =>
    codes.has(flightNumber.trim().slice(0, 2).toUpperCase()) ||
    (!!operatedBy && names.has(plain(operatedBy.split(/ (?:for|as|dba) /i)[0])));

  return {
    lowCost({ segments }: Pick<FlightOffer, 'segments'>): NonNullable<FlightOffer['lowCost']> {
      const count = segments.filter(isLowCost).length;
      return !count ? 'none' : count === segments.length ? 'all' : 'some';
    },
  };
}
