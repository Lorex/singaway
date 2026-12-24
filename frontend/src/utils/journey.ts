import type { MultiCityLeg, TripType } from '../types/flight';
import type { SearchFormValues } from '../components/SearchForm';
import { addDaysToDate, getDayOffset, type NamedSlot, type TimeSlot } from './format';
import { findArea, mainAirports } from './places';
import { customRange, timeRange } from './ranges';
import { carrierLimits } from './carriers';
import type { MapLeg } from './worldMap';

export const periods: Record<NamedSlot, string> = {
  all: '不限時段',
  redeye: '凌晨 00:00–05:59',
  morning: '早上 06:00–11:59',
  afternoon: '下午 12:00–17:59',
  evening: '晚上 18:00–23:59',
  prefer_redeye: '紅眼優先',
  exclude_morning: '避開早班 06:00–11:59',
  exclude_evening: '避開晚班 18:00–23:59',
};
const isNamed = (slot: string): slot is NamedSlot => Object.hasOwn(periods, slot);
export function slotName(slot: TimeSlot) {
  return isNamed(slot) ? periods[slot] : timeRange(...customRange(slot)!);
}
export const presets: Record<string, TimeSlot[]> = {
  午去午回: ['afternoon', 'afternoon'],
  午去晚回: ['afternoon', 'evening'],
  早去午回: ['morning', 'afternoon'],
  早去晚回: ['morning', 'evening'],
  盡量紅眼: ['prefer_redeye', 'prefer_redeye'],
  只要紅眼: ['redeye', 'redeye'],
  不要鳥時段: ['exclude_evening', 'exclude_morning'],
};

export function slotChange(values: SearchFormValues, index: number, slot: TimeSlot) {
  const slots = Array.from(
    { length: values.tripType === 'multi_city' ? values.multiLegs.length : 2 },
    (_, i) => (i === index ? slot : (values.slots?.[i] ?? 'all')),
  );
  return { ...values, slots };
}

export function switchTrip(v: SearchFormValues, tripType: TripType): SearchFormValues {
  if (v.tripType === tripType) return v;
  const multi = v.tripType === 'multi_city';
  const {
    origin,
    destination,
    date: outboundDate,
  } = multi
    ? v.multiLegs[0]
    : {
        ...(tripType === 'multi_city' ? mainAirports(v) : v),
        date: v.outboundDate,
      };
  const returnDate = multi ? v.multiLegs.at(-1)!.date : v.returnDate;
  const multiLegs =
    tripType === 'multi_city'
      ? [
          { origin, destination, date: outboundDate },
          { origin: destination, destination: origin, date: returnDate },
        ]
      : v.multiLegs;
  return {
    ...v,
    origin,
    destination,
    outboundDate,
    returnDate,
    tripType,
    multiLegs,
    returnCabinClass: undefined,
    slots: [
      v.slots?.[0] ?? 'all',
      multi ? (v.slots?.[v.multiLegs.length - 1] ?? 'all') : (v.slots?.[1] ?? 'all'),
    ],
  };
}

export function editLeg(v: SearchFormValues, index: number, leg: MultiCityLeg): SearchFormValues {
  const { origin, destination, date } = leg;
  if (v.tripType === 'multi_city') {
    const multiLegs = v.multiLegs.slice();
    multiLegs[index] = leg;
    return { ...v, multiLegs };
  }
  if (index === 1) return { ...v, origin: destination, destination: origin, returnDate: date };
  return {
    ...v,
    origin,
    destination,
    outboundDate: date,
    returnDate: date > v.returnDate ? date : v.returnDate,
  };
}

/** Take over a route drawn on the map. Several legs that end up as one are a one-way ticket. */
export function applyRoute(
  v: SearchFormValues,
  legs: MapLeg[],
  chosen: TripType = v.tripType,
): SearchFormValues {
  const next = switchTrip(v, chosen === 'multi_city' && legs.length === 1 ? 'one_way' : chosen);
  if (next.tripType !== 'multi_city') return { ...next, ...legs[0] };
  let last = '';
  const multiLegs = legs.map(({ origin, destination }, i) => {
    last = next.multiLegs[i]?.date ?? addDaysToDate(last, 3);
    return { origin, destination, date: last };
  });
  return { ...next, multiLegs, slots: next.slots?.slice(0, legs.length) };
}

export function restoreSearch(raw: string | null, defaults: SearchFormValues, today: string) {
  if (!raw) return defaults;
  try {
    const v: SearchFormValues = JSON.parse(raw);
    const date = (s: string) =>
      typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s));
    const code = (s: string) => typeof s === 'string' && /^[A-Z]{3}$/.test(s);
    const place = (s: string) => code(s) || (typeof s === 'string' && !!findArea(s));
    const cabin = (s: string) => ['economy', 'premium_economy', 'business', 'first'].includes(s);
    if (
      !place(v.origin) ||
      !place(v.destination) ||
      !date(v.outboundDate) ||
      !date(v.returnDate) ||
      v.outboundDate > v.returnDate ||
      !Number.isInteger(v.adults) ||
      v.adults < 1 ||
      v.adults > 9 ||
      !cabin(v.cabinClass) ||
      (v.returnCabinClass && !cabin(v.returnCabinClass)) ||
      !['multi_city', 'one_way', 'round_trip'].includes(v.tripType) ||
      typeof v.direct !== 'boolean' ||
      !code(v.currency) ||
      !Array.isArray(v.multiLegs) ||
      v.multiLegs.length < 2 ||
      v.multiLegs.length > 4 ||
      v.multiLegs.some(
        (l, i) =>
          !code(l.origin) ||
          !code(l.destination) ||
          !date(l.date) ||
          (i > 0 && l.date < v.multiLegs[i - 1].date),
      ) ||
      (v.carriers !== undefined && !Object.hasOwn(carrierLimits, v.carriers)) ||
      (v.slots && (!Array.isArray(v.slots) || v.slots.some((s) => !isNamed(s) && !customRange(String(s)))))
    )
      return defaults;
    if (v.outboundDate < today) {
      v.returnDate = addDaysToDate(
        defaults.outboundDate,
        getDayOffset(v.outboundDate, v.returnDate),
      );
      v.outboundDate = defaults.outboundDate;
    }
    const first = v.multiLegs[0].date;
    if (first < today)
      v.multiLegs = v.multiLegs.map((l) => ({
        ...l,
        date: addDaysToDate(defaults.outboundDate, getDayOffset(first, l.date)),
      }));
    return v;
  } catch {
    return defaults;
  }
}
