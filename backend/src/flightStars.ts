import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FlightOffer, ProviderId } from './providers/types.js';

export const starKeyPattern = /^[A-Z0-9]{2}\d{1,4}[A-Z]?(?:\/[A-Z0-9]{2}\d{1,4}[A-Z]?)*$/;

export function flightStarKey(segments: Pick<FlightOffer['segments'][number], 'flightNumber'>[]) {
  const numbers = segments.map(({ flightNumber }) =>
    flightNumber
      .replace(/\s/g, '')
      .toUpperCase()
      .replace(/^(.{2})0+(?=\d)/, '$1'),
  );
  if (!numbers.length || numbers.some((n) => n.includes('/'))) return null;
  const key = numbers.join('/');
  return starKeyPattern.test(key) ? key : null;
}

export function openFlightStars(
  filename = fileURLToPath(new URL('../data/singaway.sqlite', import.meta.url)),
) {
  mkdirSync(dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.exec(`
    CREATE TABLE IF NOT EXISTS starred_flights (
      profile TEXT NOT NULL,
      provider TEXT NOT NULL,
      flight_numbers TEXT NOT NULL,
      PRIMARY KEY (profile, provider, flight_numbers)
    ) WITHOUT ROWID
  `);
  const add = db.prepare('INSERT OR IGNORE INTO starred_flights VALUES (?, ?, ?)');
  const remove = db.prepare(
    'DELETE FROM starred_flights WHERE profile = ? AND provider = ? AND flight_numbers = ?',
  );
  const list = db
    .prepare<[string, ProviderId], string>(
      'SELECT flight_numbers FROM starred_flights WHERE profile = ? AND provider = ?',
    )
    .pluck();
  return {
    set(profile: string, provider: ProviderId, key: string, starred: boolean) {
      (starred ? add : remove).run(profile, provider, key);
    },
    list(profile: string, provider: ProviderId) {
      return new Set(list.all(profile, provider));
    },
    close: () => db.close(),
  };
}

// Keep personalized flags and sorting out of the shared flight search cache.
export function rankStarredFlights(offers: FlightOffer[], stars: Set<string>) {
  return offers
    .map((offer) => {
      const starKey = flightStarKey(offer.segments);
      return { ...offer, starKey, starred: !!starKey && stars.has(starKey) };
    })
    .sort((a, b) => Number(b.starred) - Number(a.starred));
}
