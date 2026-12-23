import type { BaggageGuide, BookingTicket } from '../types/flight';
import type { fareTerms } from './fareTerms';

type Terms = ReturnType<typeof fareTerms>;
type Rule = BaggageGuide['rules'][number];

function normalize(value: string) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchingRule(guide: BaggageGuide, title = '') {
  const name = normalize(title);
  const prefix = guide.cabin.replace('_', ' ');
  const short = name.startsWith(prefix + ' ') ? name.slice(prefix.length + 1) : name;
  const matches = guide.rules.filter(({ family }) => {
    const key = normalize(family);
    return key !== '*' && (key === name || key === short);
  });
  const candidates = matches.length ? matches : guide.rules.filter((r) => r.family === '*');
  const [first] = candidates;
  if (
    first &&
    candidates.every(
      (r) => r.pieces === first.pieces && r.kgEach === first.kgEach && r.totalKg === first.totalKg,
    )
  )
    return first;
}

export type QuoteGuide = BaggageGuide & { marketingMismatch?: boolean };

export function eligibleGuide(guide?: QuoteGuide, ticket?: BookingTicket): QuoteGuide | undefined {
  if (!guide || (guide.directOnly && !ticket?.isAirline)) return;
  const flights = ticket?.marketedAs?.map((n) => n.replace(/\s/g, '').toUpperCase());
  if (flights?.length) {
    if (guide.flightNumbers?.length) {
      if (!guide.flightNumbers.every((n) => flights.includes(n))) {
        // A seller may use a codeshare number. The selected flight's cabin limits
        // are still useful, but the seller's fare family belongs to another ticket.
        if (guide.directOnly) return;
        return { ...guide, marketingMismatch: true };
      }
    } else if (flights.some((n) => !n.startsWith(guide.carrier))) return;
  }
  return guide;
}

// A paid add-on or a missing allowance is never evidence of a free checked bag.
function freeCount(value: string) {
  const text = normalize(value);
  if (
    /^(?:1st checked bag free|first checked bag free|第\s*(?:1|一)\s*件[託托]運(?:行李)?免費)$/.test(
      text,
    )
  )
    return 1;
  const match =
    text.match(/^(\d+) (?:free checked bags?|checked bags? (?:free|included))$/) ??
    text.match(/^(?:依票價含|含|已含|免費)\s*(\d+)\s*件(?:免費)?[託托]運(?:行李)?$/);
  return match ? Number(match[1]) : undefined;
}

function weightLabel(rule: Rule) {
  if (rule.totalKg) return '總重 ' + rule.totalKg + ' kg';
  if (rule.kgEach) return '每件 ' + rule.kgEach + ' kg';
  return '';
}

// Only use the lower bound when the complete published family list is accounted for.
export function familyFloor(guide?: BaggageGuide) {
  const names = guide?.verifiedFamilies;
  if (!guide || !names?.length) return;
  const groups = new Map<number, string[]>();
  const kg = guide.rules[0]?.kgEach;
  if (!kg || guide.rules.some((r) => !r.pieces || r.kgEach !== kg || r.totalKg)) return;
  for (const name of names) {
    const rule = guide.rules.find((r) => r.family === name);
    if (!rule?.pieces) return;
    groups.set(rule.pieces, [...(groups.get(rule.pieces) ?? []), name]);
  }
  const pieces = Math.min(...groups.keys());
  if (guide.rules.some((r) => r.pieces! < pieces)) return;
  return {
    pieces,
    kg,
    detail: Array.from(
      groups,
      ([count, families]) => families.join('、') + ' ' + count + ' 件',
    ).join('，'),
  };
}

const LOWEST_FARE_EXCLUDED = '最低票種不含託運行李（參考）';

/** The fares that do include a checked bag, when only the lowest fare is known to have none. */
export function faresWithBags(checked: string, guide?: BaggageGuide) {
  if (checked !== LOWEST_FARE_EXCLUDED || !guide) return '';
  const groups = new Map<string, string[]>();
  for (const rule of guide.rules) {
    if (rule.pieces === 0) continue;
    const kg = rule.totalKg ?? rule.kgEach;
    const allowance = compact(rule.pieces ?? undefined, kg ? kg + ' kg' : undefined, !!rule.totalKg);
    groups.set(allowance, [...(groups.get(allowance) ?? []), rule.family]);
  }
  if (!groups.size) return '其他票種請核對票面';
  return Array.from(groups, ([allowance, names]) => {
    // Published names often come in pairs. Drop the English ones when each has a Chinese name.
    const local = names.filter((name) => /\p{Script=Han}/u.test(name));
    const shown = local.length * 2 === names.length ? local : names;
    return shown.join('、') + (allowance === 'N/A' ? '有含' : '含 ' + allowance);
  }).join('，');
}

export function checkedAllowance(terms: Terms, guide?: QuoteGuide, ticket?: BookingTicket) {
  const original = { checked: terms.checked, weight: terms.weight, bagFee: terms.bagFee };
  guide = eligibleGuide(guide, ticket);
  if (!guide || terms.weight) return original;
  if (guide.marketingMismatch && terms.checked) return original;
  const rule = guide.marketingMismatch ? undefined : matchingRule(guide, ticket?.optionTitle);
  if (!terms.checked) {
    if (!rule) {
      const floor = familyFloor(guide);
      if (!floor)
        return guide.rules.some((r) => r.pieces === 0)
          ? { checked: LOWEST_FARE_EXCLUDED, weight: '', bagFee: '' }
          : original;
      const weight = '每件 ' + floor.kg + ' kg（參考）';
      return {
        checked: '至少含 ' + floor.pieces + ' 件免費託運行李，' + weight,
        weight,
        bagFee: '',
      };
    }
    const weight = weightLabel(rule);
    const included =
      rule.pieces === 0
        ? '不含託運行李'
        : rule.pieces
          ? '含 ' + rule.pieces + ' 件免費託運行李'
          : '含託運行李';
    return {
      checked: included + (weight ? '，' + weight : '') + '（參考）',
      weight: weight && weight + '（參考）',
      bagFee: '',
    };
  }
  const [first, ...extras] = terms.checked.split(' / ');
  const count = freeCount(first);
  if (extras.some((text) => !/^(?:[2-9](?:nd|rd|th) checked bag|第\s*[2-9]\s*件)/i.test(text)))
    return original;
  if (!count || (rule?.pieces != null && rule.pieces !== count)) return original;
  let weight = rule ? weightLabel(rule) : '';
  if (!weight) {
    // Without a fare name, use only a consistent per-piece limit, never a pooled weight.
    const candidates = guide.rules.filter((r) => r.pieces !== 0);
    const kg = candidates[0]?.kgEach ?? guide.standardKg;
    if (!kg || candidates.some((r) => r.totalKg || (r.kgEach != null && r.kgEach !== kg)))
      return original;
    weight = '每件 ' + kg + ' kg';
  }
  return {
    ...original,
    checked: ['含 ' + count + ' 件免費託運行李，' + weight + '（參考）', ...extras].join(' / '),
    weight: weight + '（參考）',
  };
}

export function dimensions(sides?: number[], linear?: number) {
  return [sides && sides.join(' × ') + ' cm', linear && '三邊合計 ' + linear + ' cm']
    .filter(Boolean)
    .join(' · ');
}

export function referenceFields(guide?: BaggageGuide) {
  const personal = guide?.personalItem;
  const kg = guide?.carryKgEach ?? guide?.carryTotalKg;
  const personalSize = Array.isArray(personal) ? dimensions(personal) : '';
  const personalAllowance = [
    guide?.personalPieces && guide.personalPieces + ' 件',
    typeof personal === 'string' &&
      { allowed: '可攜帶', none: '不另含', shared: '與手提共用額度' }[personal],
    guide?.personalKg && guide.personalKg + ' kg',
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    personalSize,
    personalAllowance,
    cabin: [
      dimensions(guide?.carryCm, guide?.carryLinearCm),
      kg && (guide?.carryTotalKg ? '合計 ' : '每件 ') + kg + ' kg',
    ]
      .filter(Boolean)
      .join(' · '),
    personal: [personalAllowance, personalSize].filter(Boolean).join(' · '),
    size: dimensions(guide?.checkedCm, guide?.linearCm),
    fee: guide?.firstBag ? guide.firstBag + '（' + guide.feeConditions + '）' : '',
  };
}

function compact(count?: number, kg?: string, total = false) {
  if (!kg) return count ? count + ' 件' : 'N/A';
  if (total) return count && count > 1 ? count + ' 件共 ' + kg : kg;
  return count ? count + ' × ' + kg : kg;
}

function weight(text: string) {
  return text
    .match(/\d+(?:[.,]\d+)?\s*(?:kg|公斤|千克|磅|lbs?)/i)?.[0]
    .replace(/\s*(kg|公斤|千克)/i, ' kg');
}

function excluded(text: string) {
  if (/不含|未含|沒有|^無|^no |not included|僅含個人物品|^0\s*(?:件|checked|carry)/i.test(text))
    return '無';
  if (
    /加購|另付|需付費|另計|付費|for a fee|(?:[$€£¥]|TWD|USD|EUR|JPY|HKD)\s*\d|\d+\s*元/i.test(text)
  )
    return '另購';
}

export function compactBaggage(carry: string, checked: string, guide?: BaggageGuide) {
  const count = Number(carry.match(/(\d+)\s*(?:件|(?:free )?carry-on)/i)?.[1]) || undefined;
  const carryWeight = weight(carry);
  const standard = guide?.carryKgEach ?? guide?.carryTotalKg;
  const canUse = !!(count || carryWeight || guide?.carryPieces || guide?.carryIncluded === 'yes');
  const sameCount = !count || !guide?.carryPieces || guide.carryPieces === count;
  const restriction = excluded(carry);
  const useKg = !restriction && canUse && sameCount && !carryWeight && standard;
  const summary = compact(
    count ?? (canUse && !carryWeight ? guide?.carryPieces : undefined),
    carryWeight ?? (useKg ? standard + ' kg' : undefined),
    /總重|合計|combined|total/i.test(carry) || (!!useKg && !!guide?.carryTotalKg),
  );
  const hand = restriction ?? (summary === 'N/A' && carry === '含隨身行李' ? '已含' : summary);
  const included = checked.split(/、第\s*[2-9]\s*件/)[0];
  const checkedCount =
    Number(included.match(/(?:含|免費|託運|^|第)\s*(\d+)\s*件/)?.[1]) || undefined;
  const hold = included.includes(' ／ ')
    ? '依航段'
    : (excluded(included) ??
      compact(checkedCount, weight(included), /總重|合計|combined|total/i.test(included)));
  return {
    hand,
    hold: included.startsWith('至少含') ? '至少 ' + hold : hold,
    reference: !!useKg || (!carry && hand !== 'N/A') || checked.includes('（參考）'),
  };
}
