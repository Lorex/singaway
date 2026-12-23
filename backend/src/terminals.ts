import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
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
interface Vote {
  other: string;
  airline: string;
  terminal: string | null;
}
type Side = 'from' | 'to';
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
  /** False when a terminal follows from other flights of the airline or airport. */
  sameFlight: boolean;
  fresh: boolean;
}

/** The airport has no terminal numbers, so there is nothing to tell apart. */
export const UNNUMBERED = 'M';

const countryOf = new Map(
  Object.entries(
    JSON.parse(readFileSync(new URL('../data/airport-countries.json', import.meta.url), 'utf8')) as Record<
      string,
      string
    >,
  ).flatMap(([country, codes]) => codes.split(' ').map((code) => [code, country] as const)),
);
const kindOf = (a: string, b: string) => {
  const [from, to] = [countryOf.get(a), countryOf.get(b)];
  return from && to ? (from === to ? 'D' : 'I') : undefined;
};

// Some records only say "international" where others give the number.
const generic = (value: string | null) => value === 'I' || value === 'D';
/** "T1", "Terminal 1" and "1" are the same terminal. */
function known(value?: string) {
  if (!value || /^(?:N\/?A|UNKNOWN|NULL|-|—)$/i.test(value)) return null;
  if (/^(?:TI|I|INT|INTL)$/i.test(value)) return 'I';
  if (/^(?:TD|D|DOM)$/i.test(value)) return 'D';
  if (/^(?:M|MAIN)$/i.test(value)) return UNNUMBERED;
  return value.toUpperCase().replace(/^T(?:ERMINAL)?\s*(?=\d)/, '');
}

function leading(values: string[], share: number) {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= values.length * share ? top[0] : undefined;
}

/**
 * The answer for every flight of one kind at an airport, or undefined where airlines differ.
 * A few stray values, such as gates, do not make an airport numbered.
 */
function wholeAirport(votes: Vote[], kind: 'I' | 'D') {
  if (votes.length < 5) return;
  const named = votes.flatMap((v) => (v.terminal && v.terminal !== UNNUMBERED ? [v.terminal] : []));
  const numbers = named.filter((v) => !generic(v));
  if (numbers.length * 3 >= votes.length) return leading(numbers, 0.95);
  return (named.length - numbers.length) * 5 >= votes.length ? kind : UNNUMBERED;
}

/**
 * Terminals learned from every schedule that is fetched. Entries belong to a flight and a route,
 * because an airline can use different terminals by route. Flights without an entry follow the
 * other flights at the airport.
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
    CREATE INDEX IF NOT EXISTS flight_terminals_destination ON flight_terminals (destination);
    CREATE TABLE IF NOT EXISTS terminal_checks (
      id TEXT PRIMARY KEY, checked INTEGER NOT NULL
    ) WITHOUT ROWID;
  `);
  // A codeshare number says nothing about the terminal that its own airline uses.
  const columns = db.pragma('table_info(flight_terminals)') as { name: string }[];
  if (!columns.some((c) => c.name === 'operating'))
    db.exec('ALTER TABLE flight_terminals ADD COLUMN operating INTEGER NOT NULL DEFAULT 0');
  // Keep a known terminal when a newer record has none or only names the kind of terminal.
  const newer = (column: string) => `${column} = CASE
    WHEN excluded.${column} IS NULL THEN ${column}
    WHEN ${column} IS NOT NULL AND excluded.${column} IN ('I', 'D', 'M') THEN ${column}
    ELSE excluded.${column} END`;
  const put = db.prepare(`
    INSERT INTO flight_terminals VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT DO UPDATE SET ${newer('from_terminal')}, ${newer('to_terminal')},
      seen = excluded.seen, checked = excluded.checked, operating = excluded.operating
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
  const votesAt = {
    from: db.prepare<[string, number], Vote>(
      `SELECT destination AS other, substr(flight, 1, 2) AS airline, from_terminal AS terminal
       FROM flight_terminals WHERE origin = ? AND operating AND checked > ?`,
    ),
    to: db.prepare<[string, number], Vote>(
      `SELECT origin AS other, substr(flight, 1, 2) AS airline, to_terminal AS terminal
       FROM flight_terminals WHERE destination = ? AND operating AND checked > ?`,
    ),
  };
  const lastCheck = db
    .prepare<[string], number>('SELECT checked FROM terminal_checks WHERE id = ?')
    .pluck();
  const setCheck = db.prepare('INSERT OR REPLACE INTO terminal_checks VALUES (?, ?)');
  const airports = new Map<
    string,
    { votes: Vote[]; both: Vote[]; all?: string; at: number }
  >();
  const save = db.transaction((rows: BoardRow[], now: number) => {
    // The latest flight of a batch is written last.
    for (const { date, flightNumber, codeshares, departure, arrival } of [...rows].sort((a, b) =>
      a.date.localeCompare(b.date),
    )) {
      if (!departure.iata || !arrival.iata) continue;
      const [from, to] = [known(departure.terminal), known(arrival.terminal)];
      for (const number of new Set([flightNumber, ...codeshares])) {
        // A record that lists a codeshare is the marketing one and names the operating flight.
        const operating = codeshares.length ? number !== flightNumber : true;
        put.run(number, departure.iata, arrival.iata, from, to, date, now, operating ? 1 : 0);
      }
    }
  });
  // One value only. Two terminals on the same route leave the answer open.
  const only = (values: (string | null)[]) => {
    const found = new Set(values.filter((v): v is string => !!v));
    return found.size === 1 ? [...found][0] : undefined;
  };
  /** Other flights of the same kind at an airport. Some terminals only serve departures. */
  function airport(code: string, other: string, side: Side, now: number) {
    const kind = kindOf(code, other);
    if (!kind) return { votes: [], both: [], all: undefined };
    const id = [code, side, kind].join();
    let entry = airports.get(id);
    if (!entry || now - entry.at > DAY) {
      const read = (s: Side) =>
        votesAt[s].all(code, now - USABLE).filter((v) => kindOf(code, v.other) === kind);
      const votes = read(side);
      const both = [...votes, ...read(side === 'from' ? 'to' : 'from')];
      entry = { votes, both, all: wholeAirport(votes, kind) ?? wholeAirport(both, kind), at: now };
      airports.set(id, entry);
    }
    return entry;
  }
  function usual(code: string, other: string, side: Side, airline: string, now: number) {
    const { votes, both, all } = airport(code, other, side, now);
    if (all) return all;
    for (const list of [votes, both]) {
      const own = list.filter((v) => v.airline === airline && v.terminal && !generic(v.terminal));
      const country = countryOf.get(other);
      const found = [own.filter((v) => countryOf.get(v.other) === country), own]
        .map((flights) => leading(flights.map((v) => v.terminal!), 0.8))
        .find(Boolean);
      if (found) return found;
    }
  }
  return {
    remember(rows: BoardRow[], now = Date.now()) {
      save(rows, now);
      airports.clear();
    },
    /** Whether a schedule was not asked for within this many days. */
    due: (id: string, days: number, now = Date.now()) => (lastCheck.get(id) ?? 0) < now - days * DAY,
    asked: (id: string, now = Date.now()) => void setCheck.run(id, now),
    /** The published value, unless every flight of this kind at the airport shows it is wrong. */
    correct(code: string, other: string, side: Side, value?: string, now = Date.now()) {
      const { all } = airport(code, other, side, now);
      const own = known(value);
      return all && (!own || generic(all) || all === UNNUMBERED) ? all : (own ?? undefined);
    },
    find(q: FlightQuery, now = Date.now()): KnownTerminals | undefined {
      const flight = flightCode(q.flightNumber);
      if (!flight) return;
      const carrier = flight.slice(0, 2);
      const row = exact.get(q.origin, q.destination, flight, now - USABLE);
      const all = sameRoute.all(q.origin, q.destination, now - USABLE);
      const airline = all.filter((r) => r.airline === carrier);
      let sameFlight = !!row;
      function end(side: Side) {
        const [code, other] = side === 'from' ? [q.origin, q.destination] : [q.destination, q.origin];
        const whole = airport(code, other, side, now).all;
        if (whole && (generic(whole) || whole === UNNUMBERED)) return whole;
        const published = row?.[side] ?? null;
        if (published && !generic(published) && published !== UNNUMBERED) return published;
        sameFlight &&= published !== null;
        const value = published ?? only(airline.map((r) => r[side]));
        if (value && !generic(value) && value !== UNNUMBERED) return value;
        return (
          usual(code, other, side, carrier, now) ??
          // Every other airline on this route agrees on the number of that terminal.
          (value && only(all.map((r) => (generic(r[side]) ? null : r[side])))) ??
          value ??
          undefined
        );
      }
      const [from, to] = [end('from'), end('to')];
      if (!from && !to && !row) return;
      return {
        ...(from && { from }),
        ...(to && { to }),
        date: row?.seen ?? airline[0]?.seen ?? q.date,
        sameFlight,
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
