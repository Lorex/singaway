import { addDaysToDate } from './format';

export function monthStart(date: string, offset = 0) {
  const day = new Date(date);
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + offset, 1))
    .toISOString()
    .slice(0, 10);
}

export function monthDays(month: string) {
  const count = new Date(Date.parse(monthStart(month, 1)) - 86_400_000).getUTCDate();
  return Array.from({ length: count }, (_, i) => addDaysToDate(month, i));
}

/** The first and last day of the trip, as it would be after choosing the hovered day. */
export function tripRange(date: string, end: string | undefined, returning: boolean, hover?: string) {
  if (!end) return { from: date, to: date };
  if (!hover) return { from: date, to: end };
  if (returning) return hover < date ? { from: date, to: end } : { from: date, to: hover };
  // The form moves the return date when the departure passes it, so there is no range to show.
  return hover > end ? { from: hover, to: hover } : { from: hover, to: end };
}

/** First of the months on show. With two months, a trip that fits in them is shown whole. */
export function openingMonth(value: string, start: string, months: number) {
  const month = monthStart(value);
  return months > 1 && month > monthStart(start) ? monthStart(month, -1) : month;
}

export const tripDays = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
