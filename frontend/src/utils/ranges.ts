import {
  extractTime,
  formatPrice,
  getDepartureTimeSlot,
  type CustomSlot,
  type TimeSlot,
} from './format';

export interface PriceLimit {
  min: number | null;
  max: number | null;
}
export const day = 24 * 60;

const minutes = (time: string) => +time.slice(0, 2) * 60 + +time.slice(3, 5);
const clock = (value: number) =>
  String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');

/** Departure hours that the user set, as "09:00-13:30". Both ends belong to the range. */
export function customRange(slot: string): [number, number] | undefined {
  const match = slot.match(/^(\d\d:[0-5]\d)-(\d\d:[0-5]\d)$/);
  if (!match) return;
  const [from, to] = [minutes(match[1]), minutes(match[2])];
  return from < to && to <= day ? [from, to] : undefined;
}

export const toSlot = (from: number, to: number): TimeSlot =>
  from <= 0 && to >= day ? 'all' : (`${clock(from)}-${clock(to)}` as CustomSlot);

const hours: Partial<Record<TimeSlot, [number, number]>> = {
  redeye: [0, 6 * 60],
  morning: [6 * 60, 12 * 60],
  afternoon: [12 * 60, 18 * 60],
  evening: [18 * 60, day],
  exclude_evening: [0, 18 * 60],
};
/** Where the two handles start. A choice with a gap in the middle covers the whole day. */
export const slotRange = (slot: TimeSlot) => customRange(slot) ?? hours[slot] ?? [0, day];
export const timeRange = (from: number, to: number) => clock(from) + '–' + clock(to);

export function matchesDepartureSlot(slot: TimeSlot, departure: string) {
  if (slot === 'all' || slot === 'prefer_redeye') return true;
  const period = getDepartureTimeSlot(departure);
  if (!period) return false;
  const range = customRange(slot);
  if (range) {
    const time = minutes(extractTime(departure));
    return time >= range[0] && time <= range[1];
  }
  if (slot === 'exclude_evening') return period !== 'evening';
  if (slot === 'exclude_morning') return period !== 'morning';
  return period === slot;
}

/** The ends of the price slider, rounded outwards to three digits of the highest. */
export function priceBounds(prices: number[]) {
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(high, 1))) - 2);
  return { min: Math.floor(low / step) * step, max: Math.ceil(high / step) * step, step };
}

export function withinPrice(price: number | null, { min, max }: PriceLimit) {
  if (min === null && max === null) return true;
  return price !== null && price >= (min ?? 0) && price <= (max ?? Infinity);
}

export function priceLabel({ min, max }: PriceLimit, currency: string) {
  if (min !== null && max !== null)
    return formatPrice(min, currency) + '–' + formatPrice(max, currency);
  if (max !== null) return formatPrice(max, currency) + ' 以下';
  return min === null ? '不限票價' : formatPrice(min, currency) + ' 以上';
}
