export function formatPrice(price: number | null, currency: string): string {
  if (price === null) {
    return '洽平台';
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
