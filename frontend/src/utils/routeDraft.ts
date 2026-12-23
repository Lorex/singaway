import type { TripType } from '../types/flight';
import { isArea } from './places';
import type { MapLeg } from './worldMap';

export type RouteEnd = 'origin' | 'destination';

/**
 * What the next click on the map does.
 * - `trip`: start a new route, or carry on with the one being drawn.
 * - `leg`: set both ends of one leg.
 * - `end`: set one end of one leg.
 */
export type Focus =
  | { kind: 'trip' }
  | { kind: 'leg'; leg: number }
  | { kind: 'end'; leg: number; end: RouteEnd };

export interface RouteDraft {
  tripType: TripType;
  legs: MapLeg[];
  focus: Focus;
  /** Departure chosen, destination still to come. */
  from?: string;
  /** The next click adds a leg after the last one instead of starting again. */
  extending?: boolean;
}

export const maxLegs = 4;

/** Where the next click flies from, or undefined when it chooses a departure. */
export function nextFrom({ legs, focus, from, extending }: RouteDraft) {
  if (focus.kind === 'end' && focus.end === 'destination') return legs[focus.leg].origin;
  return from ?? (focus.kind === 'trip' && extending ? legs.at(-1)?.destination : undefined);
}

/** Change the ticket type. Several legs carry on from the first, the other types keep only that. */
export function changeType(draft: RouteDraft, tripType: TripType): RouteDraft {
  if (draft.tripType === tripType) return draft;
  const from = draft.focus.kind === 'trip' ? draft.from : undefined;
  return {
    tripType,
    // Several legs run between single airports, so a leg to an area cannot be carried on.
    legs: draft.legs
      .slice(0, 1)
      .filter((l) => tripType !== 'multi_city' || !(isArea(l.origin) || isArea(l.destination))),
    focus: { kind: 'trip' },
    from,
    extending: tripType === 'multi_city',
  };
}

export function clickAirport(draft: RouteDraft, code: string): RouteDraft {
  const { tripType, legs, focus } = draft;
  const multi = tripType === 'multi_city';
  const from = nextFrom(draft);
  const replace = (index: number, leg: MapLeg) => legs.map((l, i) => (i === index ? leg : l));
  if (focus.kind === 'end') {
    const { leg: index, end } = focus;
    const leg = legs[index];
    const other = end === 'origin' ? 'destination' : 'origin';
    // Choosing the airport at the other end turns the leg around.
    const next =
      code === leg[other]
        ? { origin: leg.destination, destination: leg.origin }
        : { ...leg, [end]: code };
    return {
      tripType,
      legs: replace(index, next),
      focus: multi ? { kind: 'leg', leg: index } : { kind: 'trip' },
    };
  }
  if (code === from) return draft;
  if (focus.kind === 'leg') {
    if (!from) return { ...draft, from: code };
    return { tripType, legs: replace(focus.leg, { origin: from, destination: code }), focus };
  }
  if (!from) return { tripType, legs: [], focus, from: code };
  const next = [...legs, { origin: from, destination: code }];
  return { tripType, legs: next, focus, extending: multi && next.length < maxLegs };
}

/** The airports in the order visited. A leg that starts elsewhere adds its own departure. */
export function routeStops({ legs, from, focus }: RouteDraft) {
  const stops = legs.flatMap((leg, i) =>
    legs[i - 1]?.destination === leg.origin ? [leg.destination] : [leg.origin, leg.destination],
  );
  return from && focus.kind === 'trip' ? [from] : stops;
}
