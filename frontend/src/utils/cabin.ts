import type { CabinClass, FlightSegment } from '../types/flight';

export const cabins: Record<CabinClass, string> = {
  economy: '經濟艙',
  premium_economy: '豪華經濟艙',
  business: '商務艙',
  first: '頭等艙',
};

function cabinName(value?: string) {
  const raw = value?.trim();
  if (!raw) return 'N/A';
  const key = raw.toLowerCase().replace(/[\s-]+/g, '_').replace(/_class$/, '');
  return Object.hasOwn(cabins, key) ? cabins[key as CabinClass] : raw;
}

// A connecting flight can differ from the requested cabin, even on a single ticket.
export function cabinSummary(segments: Pick<FlightSegment, 'travelClass' | 'flightNumber'>[]) {
  const labels = segments.map((s) => cabinName(s.travelClass));
  if (new Set(labels).size <= 1) {
    return labels[0] && labels[0] !== 'N/A' ? labels[0] : '艙等 N/A';
  }
  return segments.map((s, i) => s.flightNumber + ' ' + labels[i]).join(' · ');
}
