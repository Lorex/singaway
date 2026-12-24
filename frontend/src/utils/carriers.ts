import type { FlightOffer } from '../types/flight';

export type CarrierLimit = 'any' | 'full' | 'low';
export const carrierLimits: Record<CarrierLimit, string> = {
  any: '廉航皆可',
  full: '不要廉航',
  low: '只要廉航',
};

/** A trip that mixes both kinds fits neither limit. */
export function matchesCarriers({ lowCost }: FlightOffer, limit: CarrierLimit) {
  return limit === 'any' || lowCost === (limit === 'low' ? 'all' : 'none');
}
