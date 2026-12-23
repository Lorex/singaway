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
import { terminalReference, matchFlight, routeKey, type Operation } from '../utils/operations';

type Board = {
  reference?: { date: string; from?: string; to?: string };
  flights: Operation[];
  error?: string;
  retryAfter?: number;
};
type Boards = Record<string, Board>;
const Context = createContext<{
  boards: Boards;
  inspect: (o: FlightOffer, open: boolean) => void;
}>({ boards: {}, inspect: () => {} });

export function FlightOperations({
  children,
  selected,
}: {
  children: ReactNode;
  selected: (FlightOffer | undefined)[];
}) {
  const [boards, setBoards] = useState<Boards>({});
  const [opened, setOpened] = useState<FlightOffer[]>([]);
  const [waiting, setWaiting] = useState(0);
  const detailed = [...opened, ...selected].flatMap((o) =>
    o?.provider === 'serpapi' ? o.segments : [],
  );
  const wanted = detailed.find(
    (s) =>
      /^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(s.flightNumber.replace(/\s/g, '').toUpperCase()) &&
      s.departureTime &&
      (!boards[routeKey(s)] || (!waiting && boards[routeKey(s)].retryAfter)),
  );
  const key = wanted && routeKey(wanted);
  const attempts = useRef(new Map<string, number>());
  useEffect(() => {
    if (!key) return;
    const [origin, destination, date, flightNumber] = key.split('/');
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/v1/flights/operations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: abort.signal,
          body: JSON.stringify({ origin, destination, date, flightNumber }),
        });
        const data: Board = await response.json();
        if (abort.signal.aborted) return;
        if (data.retryAfter && (attempts.current.get(key) ?? 0) < 2) {
          attempts.current.set(key, (attempts.current.get(key) ?? 0) + 1);
          setBoards((old) => ({ ...old, [key]: { ...data, flights: [] } }));
          setWaiting(data.retryAfter);
          return;
        }
        if (data.reference && !response.ok) {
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
  }, [key, waiting]);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaiting(0), (waiting + 1) * 1000);
    return () => clearTimeout(timer);
  }, [waiting]);
  const inspect = useCallback((o: FlightOffer, open: boolean) => {
    setOpened((old) => (open ? [o, ...old.filter((a) => a !== o)] : old.filter((a) => a !== o)));
  }, []);
  return <Context.Provider value={{ boards, inspect }}>{children}</Context.Provider>;
}

export function useOperations() {
  const { boards, inspect } = useContext(Context);
  return {
    inspect,
    terminal(
      s: FlightSegment,
      arrival = false,
    ): { terminal: string; url?: string; date?: string } | undefined {
      const original = arrival ? s.destinationTerminal : s.originTerminal;
      const op = matchFlight(boards[routeKey(s)]?.flights ?? [], s);
      const value = original || (arrival ? op?.arrival.terminal : op?.departure.terminal);
      if (value) return { terminal: value, url: undefined };
      const recent = boards[routeKey(s)]?.reference;
      const other = arrival ? recent?.to : recent?.from;
      if (other && recent)
        return { terminal: other, url: 'https://aviationstack.com/', date: recent.date };
      return terminalReference(s, arrival);
    },
    lookup(s: FlightSegment) {
      const board = boards[routeKey(s)];
      return board && matchFlight(board.flights, s);
    },
  };
}
