type DeparturePeriod = 'morning' | 'afternoon' | 'evening' | 'redeye';
export type TimeSlot = DeparturePeriod | 'all' | 'prefer_redeye' | 'exclude_evening' | 'exclude_morning';

export const CITY_NAMES_ZH: Record<string, string> = {
  TPE: '台北',
  TSA: '台北松山',
  KHH: '高雄',
  RMQ: '台中',
  NRT: '東京',
  HND: '東京羽田',
  KIX: '大阪',
  FUK: '福岡',
  CTS: '札幌',
  OKA: '沖繩',
  NGO: '名古屋',
  SDJ: '仙台',
  ICN: '首爾',
  GMP: '首爾金浦',
  PUS: '釜山',
  CJU: '濟州',
  HKG: '香港',
  MFM: '澳門',
  PVG: '上海',
  PEK: '北京',
  CAN: '廣州',
  SIN: '新加坡',
  BKK: '曼谷',
  DMK: '曼谷廊曼',
  CNX: '清邁',
  KUL: '吉隆坡',
  SGN: '胡志明市',
  HAN: '河內',
  DAD: '峴港',
  MNL: '馬尼拉',
  DPS: '峇里島',
  CGK: '雅加達',
  LAX: '洛杉磯',
  SFO: '舊金山',
  SEA: '西雅圖',
  JFK: '紐約',
  ORD: '芝加哥',
  YVR: '溫哥華',
  YYZ: '多倫多',
  LHR: '倫敦',
  CDG: '巴黎',
  FRA: '法蘭克福',
  AMS: '阿姆斯特丹',
  FCO: '羅馬',
  ZRH: '蘇黎世',
  VIE: '維也納',
  BCN: '巴塞隆納',
  SYD: '雪梨',
  MEL: '墨爾本',
  BNE: '布里斯本',
  AKL: '奧克蘭',
  DXB: '杜拜',
  IST: '伊斯坦堡',
};

export function getCityNameZh(code: string): string {
  const upper = code.trim().toUpperCase();
  return CITY_NAMES_ZH[upper] ?? upper;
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
