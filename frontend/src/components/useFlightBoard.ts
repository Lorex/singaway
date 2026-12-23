import { useEffect, useRef, useState } from 'react';
import { searchFlights } from '../api/client';
import type { FlightOffer, FlightSearchRequest, FlightSearchResponse } from '../types/flight';
import { flightIdentity } from '../utils/flightPlan';

interface Result {
  data?: FlightSearchResponse;
  error?: string;
  /** When the answer arrived. */
  at: Date;
}

interface Choice {
  key: string;
  id: string;
  identity: string;
}

export function useFlightBoard(requests: FlightSearchRequest[], split: boolean) {
  const [results, setResults] = useState<Record<string, Result>>({});
  const [choices, setChoices] = useState<Choice[]>([]);
  const running = useRef(new Set<string>());
  const pending: string[] = [];
  const selected: (FlightOffer | undefined)[] = [];
  const columns = requests.map((base, i) => {
    const previous = selected[i - 1];
    const enabled = split || !i || !!previous;
    const missingToken = !split && !!i && !!previous && !previous.departureToken;
    const key = JSON.stringify(
      split
        ? base
        : { ...base, legIndex: i, departureToken: previous?.departureToken ?? undefined },
    );
    const result = enabled && !missingToken ? results[key] : undefined;
    if (enabled && !missingToken && !result) pending.push(key);
    const data = result?.data;
    const choice = choices[i];
    const offer = choice
      ? data?.offers.find((o) =>
          key === choice.key ? o.id === choice.id : flightIdentity(o) === choice.identity,
        )
      : undefined;
    selected.push(offer);
    return {
      key,
      data,
      at: result?.at,
      offer,
      enabled,
      error: missingToken ? '這班航班無法接續查詢，請改選前一段航班。' : result?.error,
      retry: missingToken
        ? undefined
        : () =>
            setResults((prev) => {
              const next = { ...prev };
              delete next[key];
              return next;
            }),
    };
  });

  // Debounce quick preference edits. A late response is only visible under
  // its own request key, never under a different cabin or passenger count.
  useEffect(() => {
    if (!pending.length) return;
    const timer = setTimeout(() => {
      for (const key of pending) {
        if (running.current.has(key)) continue;
        running.current.add(key);
        searchFlights(JSON.parse(key))
          .then((data) => setResults((prev) => ({ ...prev, [key]: { data, at: new Date() } })))
          .catch((err) =>
            setResults((prev) => ({
              ...prev,
              [key]: {
                error: err instanceof Error ? err.message : '航班查詢失敗',
                at: new Date(),
              },
            })),
          )
          .finally(() => running.current.delete(key));
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [JSON.stringify(pending)]);

  function select(i: number, offer: FlightOffer) {
    if (selected[i] === offer) return;
    const next = split ? [...choices] : choices.slice(0, i);
    next[i] = { key: columns[i].key, id: offer.id, identity: flightIdentity(offer) };
    setChoices(next);
  }
  /** Search every leg again, even when the trip is one that was looked up before. */
  const refresh = () => setResults({});
  return { columns, selected, select, refresh };
}
