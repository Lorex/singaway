import airportNames from '../data/airportNames.json';

type DeparturePeriod = 'morning' | 'afternoon' | 'evening' | 'redeye';
export type TimeSlot = DeparturePeriod | 'all' | 'prefer_redeye' | 'exclude_evening' | 'exclude_morning';

/** City and short airport name. The airport is left out where it is the city followed by 機場. */
const names: Record<string, string> = airportNames;

/** The place itself, for destinations and for choosing every airport of a city. */
export function getCityNameZh(code: string): string {
  const upper = code.trim().toUpperCase();
  return names[upper]?.split('|')[0] ?? upper;
}

/** One airport, so that 上海浦東機場 and 上海虹橋機場 are never both shown as 上海. */
export function getAirportNameZh(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!names[upper]) return upper;
  const [city, airport] = names[upper].split('|');
  return airport ?? city + '機場';
}

export function formatPrice(price: number | null, currency: string): string {
  if (price === null) {
    return 'N/A';
  }
  try {
    return new Intl.NumberFormat('zh-TW', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(price);
  } catch {
    return `${currency} ${price.toLocaleString('zh-TW')}`;
  }
}

export function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} 分`;
  if (m === 0) return `${h} 小時`;
  return `${h} 時 ${m} 分`;
}

export function formatDurationCompact(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function getTimeOfDayRange(
  depTime: string,
  arrTime: string,
): { startPct: number; endPct: number; wrapsMidnight: boolean } | null {
  const parseMins = (val: string): number | null => {
    const match = val.match(/(\d{2}):(\d{2})/);
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
  };
  const dep = parseMins(depTime);
  const arr = parseMins(arrTime);
  if (dep === null || arr === null) return null;
  const startPct = Math.max(0, Math.min(100, (dep / 1440) * 100));
  const endPct = Math.max(0, Math.min(100, (arr / 1440) * 100));
  return {
    startPct,
    endPct,
    wrapsMidnight: arr < dep,
  };
}

export function matchesDepartureSlot(slot: TimeSlot, period: DeparturePeriod | null) {
  if (slot === 'all' || slot === 'prefer_redeye') return true;
  if (!period) return false;
  if (slot === 'exclude_evening') return period !== 'evening';
  if (slot === 'exclude_morning') return period !== 'morning';
  return period === slot;
}

export function getDepartureTimeSlot(datetime: string): DeparturePeriod | null {
  const match = datetime.match(/(\d{2}):(\d{2})/);
  if (!match) return null;
  const hour = Number(match[1]);
  if (hour > 23 || Number(match[2])>59) return null;
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour <= 23) return 'evening';
  return 'redeye';
}

export function formatDateShortWithWeekday(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  const mm = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getUTCDate()).padStart(2, '0');
  const weekdays = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
  const wd = weekdays[parsed.getUTCDay()];
  return `${mm}/${dd} ${wd}`;
}

export function extractTime(datetime: string): string {
  if (!datetime) return '--:--';
  const match = datetime.match(/(\d{2}:\d{2})/);
  return match ? match[1] : datetime;
}

export function extractDate(datetime: string): string {
  if (!datetime) return '';
  const match = datetime.match(/(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

export function getDayOffset(departure: string, arrival: string): number {
  const depDate = extractDate(departure);
  const arrDate = extractDate(arrival);
  if (!depDate || !arrDate || depDate === arrDate) return 0;
  const diffMs = new Date(`${arrDate}T00:00:00Z`).getTime() - new Date(`${depDate}T00:00:00Z`).getTime();
  return Math.round(diffMs / 86400000);
}

export function addDaysToIso(daysFromNow: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addDaysToDate(isoDate: string, days: number): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return addDaysToIso(days);
  }
  parsed.setUTCDate(parsed.getUTCDate() + days);
  const yyyy = parsed.getUTCFullYear();
  const mm = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function shortAirlineName(name: string): string {
  return name.replace(/^(\p{Script=Han}+)\s+[a-z].*$/iu, '$1');
}

export function getAirlineInitials(name: string): string {
  const clean = name.trim();
  const ascii = clean.match(/[A-Za-z]+/g);
  if (ascii && ascii.length > 0) {
    return ascii.slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  }
  return clean.slice(0, 2);
}

export function submitPostBookingLink(url: string, postData: string): void {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = url;
  form.target = '_blank';
  form.rel = 'noopener noreferrer';
  form.style.display = 'none';

  const params = new URLSearchParams(postData);
  for (const [key, value] of params.entries()) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = key;
    input.value = value;
    form.appendChild(input);
  }

  document.body.appendChild(form);
  form.submit();
  document.body.removeChild(form);
}
