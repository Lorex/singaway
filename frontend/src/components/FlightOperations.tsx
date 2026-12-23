import { useMarketingFlights } from './BookingQuotes';
import { useTerminals } from './useTerminals';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { FlightOffer, FlightSegment } from '../types/flight';
import {
  resolveTerminal,
  matchFlight,
  routeKey,
  type KnownTerminals,
  type Operation,
} from '../utils/operations';

type Board = {
  reference?: { date: string; from?: string; to?: string };
  flights: Operation[];
  codeshares?: string[];
  checked?: string;
  error?: string;
  retryAfter?: number;
};
type Boards = Record<string, Board>;
const Context = createContext<{
  boards: Boards;
  marketing: Record<string, string[]>;
  known: Record<string, KnownTerminals>;
  pending: ReadonlySet<string>;
  inspect: (o: FlightOffer, open: boolean) => void;
}>({ boards: {}, marketing: {}, known: {}, pending: new Set(), inspect: () => {} });

export function FlightOperations({
  children,
  selected,
  listed,
  manyRoutes,
}: {
  children: ReactNode;
  selected: (FlightOffer | undefined)[];
  listed: FlightOffer[];
  /** The list covers a whole area, with too many routes to look up each. */
  manyRoutes: boolean;
}) {
  const { known, pending } = useTerminals(listed, manyRoutes);
  const [boards, setBoards] = useState<Boards>({});
  const [opened, setOpened] = useState<FlightOffer[]>([]);
  const [waiting, setWaiting] = useState(0);
  const offers = [...opened, ...selected].filter(
    (o): o is FlightOffer => o?.provider === 'serpapi',
  );
  const marketing = useMarketingFlights(offers);
  const signature = (id: string) => marketing[id]?.join(',') ?? '';
  const wanted = offers
    .flatMap((o) => o.segments)
    .find((s) => {
      const id = routeKey(s);
      const board = boards[id];
      return (
        /^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(s.flightNumber.replace(/\s/g, '').toUpperCase()) &&
        s.departureTime &&
        (!board ||
          (!waiting && (board.retryAfter || (signature(id) && board.checked !== signature(id)))))
      );
    });
  const key = wanted && routeKey(wanted);
  const checked = key ? signature(key) : '';
  const attempts = useRef(new Map<string, number>());
  useEffect(() => {
    if (!key) return;
    const [origin, destination, date, flightNumber, departureTime] = key.split('/');
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/v1/flights/operations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: abort.signal,
          body: JSON.stringify({
            origin,
            destination,
            date,
            flightNumber,
            departureTime,
            marketedAs: checked ? checked.split(',') : [],
          }),
        });
        const data: Board = { ...(await response.json()), checked };
        if (abort.signal.aborted) return;
        if (data.retryAfter && (attempts.current.get(key) ?? 0) < 2) {
          attempts.current.set(key, (attempts.current.get(key) ?? 0) + 1);
          setBoards((old) => ({ ...old, [key]: { ...data, flights: [] } }));
          setWaiting(data.retryAfter);
          return;
        }
        if ((data.reference || data.codeshares?.length) && !response.ok) {
          setBoards((old) => ({ ...old, [key]: { ...data, flights: [], retryAfter: undefined } }));
          return;
        }
        if (!response.ok || !Array.isArray(data.flights))
          throw Error(data.error || '航班資料暫時無法取得');
        setBoards((old) => ({
          ...old,
          [key]: data,
        }));
      } catch (err) {
        if (!abort.signal.aborted)
          setBoards((old) => ({
            ...old,
            [key]: {
              ...old[key],
              checked,
              flights: old[key]?.flights ?? [],
              error: err instanceof Error ? err.message : '航班資料無法取得',
            },
          }));
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [key, waiting, checked]);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaiting(0), (waiting + 1) * 1000);
    return () => clearTimeout(timer);
  }, [waiting]);
  const inspect = useCallback((o: FlightOffer, open: boolean) => {
    setOpened((old) => (open ? [o, ...old.filter((a) => a !== o)] : old.filter((a) => a !== o)));
  }, []);
  return <Context.Provider value={{ boards, marketing, known, pending, inspect }}>{children}</Context.Provider>;
}

export function useOperations() {
  const { boards, marketing, known, pending, inspect } = useContext(Context);
  return {
    inspect,
    terminal(s: FlightSegment, arrival = false) {
      return resolveTerminal(s, arrival, boards[routeKey(s)], known[routeKey(s)]);
    },
    terminalPending: (s: FlightSegment) => pending.has(routeKey(s)),
    numbers(s: FlightSegment) {
      const id = routeKey(s);
      const board = boards[id];
      const codeshares =
        board?.codeshares ?? matchFlight(board?.flights ?? [], s)?.codeshares ?? [];
      return {
        codeshares,
        marketing: (marketing[id] ?? []).filter((n) => !codeshares.includes(n)),
      };
    },
    lookup(s: FlightSegment) {
      const board = boards[routeKey(s)];
      return board && matchFlight(board.flights, s);
    },
  };
}
