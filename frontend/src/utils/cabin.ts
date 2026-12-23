import type { CabinClass, FlightSegment } from '../types/flight';

export const cabins: Record<CabinClass, string> = {
  economy: '經濟艙',
  premium_economy: '豪華經濟艙',
  business: '商務艙',
  first: '頭等艙',
};

/** The cabin of a flight, given in English or Chinese. */
export function cabinOf(value = ''): CabinClass | undefined {
  const raw = value.trim();
  const key = raw.toLowerCase().replace(/[\s-]+/g, '_').replace(/_class$/, '');
  return (Object.keys(cabins) as CabinClass[]).find((k) => k === key || cabins[k] === raw);
}

function cabinName(value?: string) {
  const cabin = cabinOf(value);
  if (cabin) return cabins[cabin];
  const raw = value?.trim();
  return !raw || /^(?:n\/?a|unknown|[-—])$/i.test(raw) ? '未提供' : raw;
}

// A connecting flight can differ from the requested cabin, even on a single ticket.
export function cabinSummary(segments: Pick<FlightSegment, 'travelClass' | 'flightNumber'>[]) {
  const labels = segments.map((s) => cabinName(s.travelClass));
  if (new Set(labels).size <= 1) {
    return labels[0] && labels[0] !== '未提供' ? labels[0] : '艙等未提供';
  }
  return segments.map((s, i) => s.flightNumber + ' ' + labels[i]).join(' · ');
}
