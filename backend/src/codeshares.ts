import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';

export interface FlightQuery {
  origin: string;
  destination: string;
  date: string;
  flightNumber: string;
  departureTime?: string;
  marketedAs?: string[];
}

export function flightCode(value: unknown) {
  if (typeof value !== 'string') return;
  const code = value
    .replace(/\s/g, '')
    .toUpperCase()
    .replace(/^(.{2})0+(?=\d)/, '$1');
  return /^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(code) ? code : undefined;
}

export function openCodeshares(
  filename = fileURLToPath(new URL('../data/singaway.sqlite', import.meta.url)),
) {
  const db = new Database(filename);
  db.exec(`
    CREATE TABLE IF NOT EXISTS flight_codeshares (
      service TEXT NOT NULL, flight TEXT NOT NULL, partner TEXT NOT NULL, expires INTEGER NOT NULL,
      PRIMARY KEY (service, flight, partner)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS flight_codeshares_expiry ON flight_codeshares(expires);
  `);
  const find = db
    .prepare<[string, string, number], string>(
      'SELECT partner FROM flight_codeshares WHERE service=? AND flight=? AND expires>?',
    )
    .pluck();
  const put = db.prepare('INSERT OR REPLACE INTO flight_codeshares VALUES (?,?,?,?)');
  const prune = db.prepare('DELETE FROM flight_codeshares WHERE expires<=?');
  const service = (q: FlightQuery) => [q.date, q.origin, q.destination, q.departureTime].join('/');
  const save = db.transaction(
    (links: (FlightQuery & { partners: string[] })[], expires: number) => {
      prune.run(Date.now());
      for (const link of links) {
        const key = service(link);
        for (const other of link.partners) {
          put.run(key, link.flightNumber, other, expires);
          put.run(key, other, link.flightNumber, expires);
        }
      }
    },
  );
  const indexed = new WeakSet<object>();
  return {
    get(q: FlightQuery) {
      if (!q.departureTime) return [];
      return find.all(service(q), q.flightNumber, Date.now());
    },
    remember(board: object, links: (FlightQuery & { partners: string[] })[], expires: number) {
      if (!links.length || indexed.has(board)) return;
      save(links, expires);
      indexed.add(board);
    },
    close: () => db.close(),
  };
}

let links: ReturnType<typeof openCodeshares> | undefined;
export function codeshareStore() {
  return (links ??= openCodeshares());
}
