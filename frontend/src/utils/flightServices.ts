import type { FlightOffer, FlightSegment } from '../types/flight';

const names: Record<string, string> = {
  'stream media to your device': '自備裝置串流影音',
  'on-demand video': '隨選影音',
  'live tv': '直播電視',
  'wi-fi for a fee': '付費 Wi-Fi',
  'wi-fi': 'Wi-Fi（費用未提供）',
  'free wi-fi': '免費 Wi-Fi',
  'individual suite': '獨立套房',
  'lie flat seat': '可平躺座椅',
  'fully flat seat': '可平躺座椅',
  'angled flat seat': '斜躺平座椅',
  'extra reclining seat': '加大傾斜座椅',
  'standard recliner seat': '標準可後傾座椅',
  'recliner seat': '可後傾座椅',
  'economy light': '輕省經濟艙',
  'basic economy': '基本經濟艙',
  'economy': '經濟艙',
  'premium economy': '豪華經濟艙',
  'business class': '商務艙',
  'first class': '頭等艙',
  'checked baggage for a fee': '託運行李需加購',
  'bag and fare conditions depend on the return flight': '行李與票價條件依回程航班而定',
  'no refunds': '不可退票',
  'ticket changes for a fee': '改票需付費',
  'seat selection for a fee': '選位需付費',
  'free seat selection': '免費選位',
  'standard seat': '標準座位',
  'checked bag not included': '不含託運行李',
  'no checked baggage': '不含託運行李',
  'carry-on only': '僅含隨身行李',
  'no free checked bags': '不含免費託運行李',
  'no free carry-on': '不含免費手提行李',
  'carry-on bag not included': '不含手提行李',
  'carry-on for a fee': '手提行李需加購',
  'no carry-on': '不含隨身行李',
  'no checked bags': '不含託運行李',
  'meal provided': '提供餐點',
  'meals for purchase': '可加購餐點',
  'no meals': '不供餐',
};

export function serviceText(value: string) {
  const text = value.trim().replace(/\s+/g, ' ');
  const key = text
    .toLowerCase()
    .replace(/[‐‑–]/g, '-')
    .replace(/wi fi|wifi/g, 'wi-fi')
    .replace(/^(lie|fully|angled)-flat /, '$1 flat ')
    .replace(/ seats$/, ' seat');
  if (/^(?:n\/?a|unknown|[-—])$/i.test(key)) return '未提供';
  const outlet = key.match(
    /^(some seats? with |in[- ]seat )?(power|usb)(?: outlets?)?(?:\s*(?:&|and|\+)\s*(power|usb))?(?: outlets?)?$/,
  );
  if (outlet) {
    const where = outlet[1]?.startsWith('some') ? '部分座位提供' : '座椅';
    const kind = outlet[3] ? '電源與 USB' : outlet[2] === 'usb' ? 'USB' : '電源';
    if (key === 'in-seat power') return '座椅電源';
    if (kind === 'USB') return where + ' USB 插座';
    return where + kind + (kind.endsWith('USB') ? ' 插座' : '插座');
  }
  if (Object.hasOwn(names, key)) return names[key];
  const seat = key.match(/^(?:(above|below) )?average legroom(?:\s*[(（](.*)[)）])?$/);
  if (seat) {
    const space = seat[1] === 'above' ? '較寬敞' : seat[1] === 'below' ? '較窄' : '一般';
    return '椅距' + (seat[2] ? ' ' + seat[2].replace(/\s*in$/, ' 英吋') : '') + '（' + space + '）';
  }
  return text
    .replace(
      /^(\d+) (free )?checked bags?\s*[,:(-]?\s*(?:up to )?(\d+(?:\.\d+)?\s*(?:kg|lbs?))\s*(?:each|per (?:bag|piece))\)?$/i,
      (_, count, free, weight) => (free ? '免費' : '') + '託運 ' + count + ' 件，每件 ' + weight,
    )
    .replace(/^(\d+) checked bags?$/i, '託運 $1 件')
    .replace(
      /^checked (?:baggage|bags?|luggage)(?: allowance)?\s*[:：]?\s*(\d+)\s*[x×]\s*(\d+(?:\.\d+)?\s*(?:kg|lbs?))$/i,
      '託運 $1 件，每件 $2',
    )
    .replace(
      /^(?:total |combined )?checked (?:baggage|bags?|luggage)(?: allowance)?\s*[:：]?\s*(?:up to )?(\d+(?:\.\d+)?\s*(?:kg|lbs?))\s*(?:in total|total|combined)$/i,
      '託運總重 $1',
    )
    .replace(
      /^(?:total |combined )checked (?:baggage|bags?|luggage)(?: allowance)?\s*[:：]?\s*(\d+(?:\.\d+)?\s*(?:kg|lbs?))$/i,
      '託運總重 $1',
    )
    .replace(
      /^checked (?:baggage|bags?|luggage)(?: allowance)?\s*[:：]?\s*(\d+(?:\.\d+)?\s*(?:kg|lbs?))$/i,
      '託運 $1',
    )
    .replace(/^(\d+)(?:st|nd|rd|th) checked bags? free$/i, '第 $1 件託運免費')
    .replace(/^(\d+) free checked bags?$/i, '含 $1 件免費託運行李')
    .replace(/^(\d+) free carry-ons?$/i, '含 $1 件隨身行李')
    .replace(/^(\d+)(?:st|nd|rd|th) checked bag up to (.+?) free$/i, '第 $1 件託運行李 $2 內免費')
    .replace(/^(\d+)(?:st|nd|rd|th) checked bag\s*:\s*/i, '第 $1 件託運行李：');
}

/** Conditions worse than what most fares or cabins offer. They are shown in a warning colour. */
export function isPoor(text: string) {
  return /（較窄）|^(?:無(?=$|（)|另購|需加購|不供|不含|不可退|不可改)/.test(text);
}

export const servicePatterns = {
  meal: /餐|meal|snack|food/i,
  video: /影音|螢幕|電視|video|entertainment|\btv\b/i,
  stream: /串流|stream.*device/i,
  power: /電源|充電|插座|usb|\bpower\b/i,
  wifi: /wi[-‑ ]?fi/i,
  seat: /套房|平躺|躺平|傾斜|後傾|座位(?!提供)|椅距|legroom|(?:lie|fully|angled).flat|reclin(?:er|ing) seat/i,
  luggage: /行李|[託托]運|baggage|bags?\b|carry-on/i,
};
export type ServiceKind = keyof typeof servicePatterns;

export function serviceKinds(text: string) {
  return (Object.keys(servicePatterns) as ServiceKind[]).filter((kind) => {
    if (kind === 'video' && servicePatterns.stream.test(text)) return false;
    return servicePatterns[kind].test(text);
  });
}

// Keep segment-specific conditions scoped to that flight when changing planes.
export function flightServices(
  offer: Pick<FlightOffer, 'extensions' | 'layovers'> & {
    segments: Pick<FlightSegment, 'extensions' | 'flightNumber' | 'legroom'>[];
  },
) {
  const { segments } = offer;
  const groups = new Map<string, string[]>();
  for (const segment of segments) {
    const features = new Set([...offer.extensions, ...segment.extensions].map(serviceText));
    if (segment.legroom && ![...features].some((item) => /椅距|legroom/i.test(item))) {
      features.add('椅距 ' + segment.legroom.replace(/\s*in$/, ' 英吋'));
    }
    for (const item of features) {
      if (
        !item ||
        /碳排|二氧化碳|排放量|溫室氣體|CO[2₂]|emission|carbon|^轉機\s*\d+\s*次$/i.test(item)
      )
        continue;
      if (item === '過夜轉機' && offer.layovers.some((l) => l.overnight)) continue;
      if (!groups.has(item)) groups.set(item, []);
      groups.get(item)!.push(segment.flightNumber);
    }
  }
  return [...groups].map(([text, numbers]) => ({
    text,
    flights: numbers.length === segments.length ? '' : numbers.join(' / '),
    kinds: serviceKinds(text),
  }));
}

const comfort: ServiceKind[] = ['seat', 'power', 'wifi', 'video', 'stream', 'meal'];
const rank = ({ kinds }: { kinds: ServiceKind[] }) => {
  const i = comfort.findIndex((kind) => kinds.includes(kind));
  return i < 0 ? comfort.length : i;
};

/** Keep each segment intact for the detail rows. Only offer-level items go in shared. */
export function segmentServices(offer: Parameters<typeof flightServices>[0]) {
  const list = (extensions: string[], segment: Partial<FlightSegment>) =>
    flightServices({
      extensions,
      layovers: offer.layovers,
      segments: [{ flightNumber: '', extensions: [], ...segment }],
    })
      .filter((item) => !item.kinds.includes('luggage'))
      .sort((a, b) => rank(a) - rank(b));
  const flights = offer.segments.map((segment) => list([], segment));
  const listed = new Set(flights.flat().map((item) => item.text));
  const shared = list(offer.extensions, {}).filter((item) => !listed.has(item.text));
  return { flights, shared };
}

/** The compact icon preview lists services common to all segments just once. */
export function servicesByFlight(offer: Parameters<typeof flightServices>[0]) {
  const { flights, shared } = segmentServices(offer);
  if (flights.length < 2) return { flights, shared };
  const common = flights[0].filter(({ text }) =>
    flights.every((items) => items.some((item) => item.text === text)),
  );
  const names = new Set(common.map((item) => item.text));
  return {
    flights: flights.map((items) => items.filter((item) => !names.has(item.text))),
    shared: [...common, ...shared].sort((a, b) => rank(a) - rank(b)),
  };
}

export function terminalLabel(value?: string) {
  const label = (value ?? '')
    .trim()
    .replace(/^Terminal\s*/i, '')
    .replace(/^第?\s*(\d+)\s*航[站廈]$/, '$1');
  if (!label || /^(?:n\/?a|unknown|null|[-—])$/i.test(label)) return '未提供';
  // The airport has no terminal numbers, so the airport code says it all.
  if (/^(?:M|MAIN)$/i.test(label)) return '';
  return /^\d+[a-z]?$/i.test(label) ? 'T' + label : label;
}

const terminalNames: Record<string, string> = {
  '': '此機場的班表未標示航廈編號',
  '未提供': '航廈未提供',
  '…': '航廈查詢中',
  I: '國際線航廈',
  D: '國內線航廈',
};
/** The tooltip for a label that a card shows. */
export function terminalName(label: string) {
  return terminalNames[label] ?? '航廈 ' + label;
}
