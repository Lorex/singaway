import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import { flightCode, type FlightQuery } from './codeshares.js';

const DAY = 86_400_000;
// Terminals change with seasons, not daily. Within this period a stored flight needs no lookup.
const FRESH = 14 * DAY;
const USABLE = 90 * DAY;

interface Movement {
  iata?: string;
  terminal?: string;
}
export interface BoardRow {
  date: string;
  flightNumber: string;
  codeshares: string[];
  departure: Movement;
  arrival: Movement;
}
interface Row {
  from: string | null;
  to: string | null;
  seen: string;
  checked: number;
}
export interface KnownTerminals {
  from?: string;
  to?: string;
  /** Local departure date of the flight that this was read from. */
  date: string;
  /** False when the flight itself is unknown and only its airline's route agrees. */
  sameFlight: boolean;
  fresh: boolean;
}

// Some records only say "international" where others give the number.
const generic = (value: string | null) => !!value && /^(?:I|INT|INTL|D|DOM)$/i.test(value);
// "T1", "Terminal 1" and "1" are the same terminal.
const known = (value?: string) =>
  value && !/^(?:N\/?A|UNKNOWN|NULL|-|—)$/i.test(value)
    ? value.replace(/^T(?:ERMINAL)?\s*(?=\d)/i, '')
    : null;

/**
 * Terminals learned from every airline schedule that is fetched anyway. An airline can use
 * different terminals by route at one airport, so entries belong to a flight and a route.
 */
export function openTerminals(
  filename = fileURLToPath(new URL('../data/singaway.sqlite', import.meta.url)),
) {
  const db = new Database(filename);
  db.exec(`
    CREATE TABLE IF NOT EXISTS flight_terminals (
      flight TEXT NOT NULL, origin TEXT NOT NULL, destination TEXT NOT NULL,
      from_terminal TEXT, to_terminal TEXT, seen TEXT NOT NULL, checked INTEGER NOT NULL,
      PRIMARY KEY (origin, destination, flight)
    ) WITHOUT ROWID;
  `);
  // Keep a known terminal when a newer record has none or only names the kind of terminal.
  const newer = (column: string) => `${column} = CASE
    WHEN excluded.${column} IS NULL THEN ${column}
    WHEN ${column} IS NOT NULL AND excluded.${column} IN ('I', 'INT', 'INTL', 'D', 'DOM') THEN ${column}
    ELSE excluded.${column} END`;
  const put = db.prepare(`
    INSERT INTO flight_terminals VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT DO UPDATE SET ${newer('from_terminal')}, ${newer('to_terminal')},
      seen = excluded.seen, checked = excluded.checked
  `);
  const fields = 'from_terminal AS "from", to_terminal AS "to", seen, checked';
  const exact = db.prepare<[string, string, string, number], Row>(
    `SELECT ${fields} FROM flight_terminals
     WHERE origin = ? AND destination = ? AND flight = ? AND checked > ?`,
  );
  const sameRoute = db.prepare<[string, string, number], Row & { airline: string }>(
    `SELECT ${fields}, substr(flight, 1, 2) AS airline FROM flight_terminals
     WHERE origin = ? AND destination = ? AND checked > ? ORDER BY checked DESC`,
  );
  const save = db.transaction((rows: BoardRow[], now: number) => {
    // The latest flight of a batch is written last.
    for (const { date, flightNumber, codeshares, departure, arrival } of [...rows].sort((a, b) =>
      a.date.localeCompare(b.date),
    )) {
      if (!departure.iata || !arrival.iata) continue;
      const [from, to] = [known(departure.terminal), known(arrival.terminal)];
      for (const number of new Set([flightNumber, ...codeshares]))
        put.run(number, departure.iata, arrival.iata, from, to, date, now);
    }
  });
  // One value only. Two terminals on the same route leave the answer open.
  const only = (values: (string | null)[]) => {
    const found = new Set(values.filter((v): v is string => !!v));
    return found.size === 1 ? [...found][0] : undefined;
  };
  return {
    remember: (rows: BoardRow[], now = Date.now()) => save(rows, now),
    find(q: FlightQuery, now = Date.now()): KnownTerminals | undefined {
      const flight = flightCode(q.flightNumber);
      if (!flight) return;
      const row = exact.get(q.origin, q.destination, flight, now - USABLE);
      const all = sameRoute.all(q.origin, q.destination, now - USABLE);
      const airline = all.filter((r) => r.airline === flight.slice(0, 2));
      function end(side: 'from' | 'to') {
        const value = row?.[side] ?? only(airline.map((r) => r[side]));
        if (!generic(value ?? null)) return value;
        // Every other airline on this route agrees on the number of that terminal.
        return only(all.map((r) => (generic(r[side]) ? null : r[side]))) ?? value;
      }
      const [from, to] = [end('from'), end('to')];
      if (!from && !to && !row) return;
      return {
        ...(from && { from }),
        ...(to && { to }),
        date: row?.seen ?? airline[0].seen,
        sameFlight: !!row,
        fresh: !!row && row.checked > now - FRESH,
      };
    },
    close: () => db.close(),
  };
}

let store: ReturnType<typeof openTerminals> | undefined;
export function terminalStore() {
  return (store ??= openTerminals());
}
