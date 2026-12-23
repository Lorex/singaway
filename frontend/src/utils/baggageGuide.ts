import type { BaggageGuide, BookingTicket } from '../types/flight';
import type { fareTerms } from './fareTerms';

type Terms = ReturnType<typeof fareTerms>;
type Rule = BaggageGuide['rules'][number];

function normalize(value: string) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

function byFamily<T extends { family: string; rbd?: boolean }>(
  rules: T[],
  cabin: BaggageGuide['cabin'],
  title = '',
) {
  const name = normalize(title);
  const prefix = cabin.replace('_', ' ');
  const short = name.startsWith(prefix + ' ') ? name.slice(prefix.length + 1) : name;
  const matches = rules.filter(({ family, rbd }) => {
    const key = normalize(family);
    return !rbd && key !== '*' && (key === name || key === short);
  });
  return matches.length ? matches : rules.filter((r) => r.family === '*');
}

const sameAllowance = (a: Rule, b: Rule) =>
  a.pieces === b.pieces && a.kgEach === b.kgEach && a.totalKg === b.totalKg;

function matchingRule(guide: BaggageGuide, title = '') {
  const candidates = byFamily(guide.rules, guide.cabin, title);
  const [first] = candidates;
  if (first && candidates.every((r) => sameAllowance(r, first))) return first;
}

// Cabin baggage can depend on the fare too. Without a fare name keep the shared limits.
function withFareCarry(guide: QuoteGuide, title?: string): QuoteGuide {
  if (!guide.carryRules || !title) return guide;
  const [match, ...others] = byFamily(guide.carryRules, guide.cabin, title);
  if (!match || others.some((r) => r.family !== match.family)) return guide;
  const { family, ...limits } = match;
  return { ...guide, ...limits, carryRules: undefined };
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
  return withFareCarry(guide, ticket?.optionTitle);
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

/** The name that a passenger knows. A booking class is only printed on the ticket. */
const fareName = ({ family, rbd }: Rule) => (rbd ? family.replace(/^RBD\s*/i, '訂位艙等 ') : family);

// Searches give the cabin, not the booking class. When every fare sold in the cabin is
// known, the cabin itself has an allowance: one value, or the range between its fares.
export function cabinAllowance(guide?: BaggageGuide) {
  const names = guide?.verifiedFamilies;
  if (!guide || !names?.length) return;
  const rules = names.map((name) => guide.rules.find((r) => r.family === name));
  if (!rules.every((r): r is Rule => !!r)) return;
  // Another listed fare below or above the known set means that the set is out of date.
  const all = guide.rules;
  if (all.some((r) => r.pieces === 0)) return;
  const span = (values: number[]) => {
    const [low, high] = [Math.min(...values), Math.max(...values)];
    return low === high ? String(low) : low + '–' + high;
  };
  const groups = new Map<string, string[]>();
  for (const rule of rules) {
    const value = [rule.pieces && rule.pieces + ' 件', weightLabel(rule)].filter(Boolean).join('，');
    groups.set(value, [...(groups.get(value) ?? []), fareName(rule)]);
  }
  const detail = Array.from(groups, ([value, families]) => families.join('、') + ' ' + value).join(
    '；',
  );
  const uniform = all.every((r) => sameAllowance(r, all[0]));
  const kg = all[0].kgEach;
  const pooled = all.every((r) => r.totalKg);
  if (pooled) {
    return { pieces: undefined, kg: span(all.map((r) => r.totalKg!)), total: true, uniform, detail };
  }
  // Pieces and pooled weights have no common scale.
  if (all.some((r) => r.totalKg || !r.pieces)) return;
  return {
    pieces: span(all.map((r) => r.pieces!)),
    kg: kg && all.every((r) => r.kgEach === kg) ? String(kg) : undefined,
    total: false,
    uniform,
    detail,
  };
}

const LOWEST_FARE_EXCLUDED = '最低票種不含託運行李（參考）';

/** The fares that do include a checked bag, when only the lowest fare is known to have none. */
export function faresWithBags(checked: string, guide?: BaggageGuide) {
  if (checked !== LOWEST_FARE_EXCLUDED || !guide) return '';
  // A fare can be listed under several names. The complete set has one for each.
  const known = guide.rules.filter((r) => guide.verifiedFamilies?.includes(r.family));
  const groups = new Map<string, string[]>();
  for (const rule of known.some((r) => r.pieces !== 0) ? known : guide.rules) {
    if (rule.pieces === 0) continue;
    const kg = rule.totalKg ?? rule.kgEach;
    const allowance = compact(rule.pieces ?? undefined, kg ? kg + ' kg' : undefined, !!rule.totalKg);
    groups.set(allowance, [...(groups.get(allowance) ?? []), fareName(rule)]);
  }
  if (!groups.size) return '其他票種請核對票面';
  return Array.from(groups, ([allowance, names]) => {
    // Published names often come in pairs. Drop the English ones when each has a Chinese name.
    const local = names.filter((name) => /\p{Script=Han}/u.test(name));
    const shown = local.length * 2 === names.length ? local : names;
    return shown.join('、') + (allowance === '未提供' ? '有含' : '含 ' + allowance);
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
      const without = guide.rules.filter((r) => r.pieces === 0).length;
      if (without)
        return {
          checked:
            without === guide.rules.length && guide.verifiedFamilies?.length
              ? '不含託運行李（參考）'
              : LOWEST_FARE_EXCLUDED,
          weight: '',
          bagFee: '',
        };
      const range = cabinAllowance(guide);
      if (!range) return original;
      const weight = range.kg ? (range.total ? '總重 ' : '每件 ') + range.kg + ' kg' : '';
      return {
        checked:
          (range.uniform ? '含 ' : '依票種含 ') +
          (range.pieces ? range.pieces + ' 件免費託運行李' : '託運行李') +
          (weight && '，' + weight) +
          '（參考）',
        weight: weight && weight + '（參考）',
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
  if (!kg) return count ? count + ' 件' : '未提供';
  if (total) return count && count > 1 ? count + ' 件共 ' + kg : kg;
  return count ? count + ' × ' + kg : kg;
}

function weight(text: string) {
  return text
    .match(/(?:\d+–)?\d+(?:[.,]\d+)?\s*(?:kg|公斤|千克|磅|lbs?)/i)?.[0]
    .replace(/\s*(kg|公斤|千克)/i, ' kg');
}

function excluded(text: string) {
  if (/不含|未含|沒有|^無|^no |not included|僅含個人物品|^0\s*(?:件|checked|carry)/i.test(text))
    return '不含';
  if (
    /加購|另付|需付費|另計|付費|for a fee|(?:[$€£¥]|TWD|USD|EUR|JPY|HKD)\s*\d|\d+\s*元/i.test(text)
  )
    return '需加購';
}

export function compactBaggage(carry: string, checked: string, guide?: BaggageGuide) {
  const count = Number(carry.match(/(\d+)\s*(?:件|(?:free )?carry-on)/i)?.[1]) || undefined;
  const carryWeight = weight(carry);
  const standard = guide?.carryKgEach ?? guide?.carryTotalKg;
  const canUse = !!(count || carryWeight || guide?.carryPieces || guide?.carryIncluded === 'yes');
  const sameCount = !count || !guide?.carryPieces || guide.carryPieces === count;
  const restriction = excluded(carry) ?? (!carry && guide?.carryPieces === 0 ? '不含' : undefined);
  const useKg = !restriction && canUse && sameCount && !carryWeight && standard;
  const summary = compact(
    count ?? (canUse && !carryWeight ? guide?.carryPieces : undefined),
    carryWeight ?? (useKg ? standard + ' kg' : undefined),
    /總重|合計|combined|total/i.test(carry) || (!!useKg && !!guide?.carryTotalKg),
  );
  const hand = restriction ?? (summary === '未提供' && carry === '含隨身行李' ? '已含' : summary);
  const included = checked.split(/、第\s*[2-9]\s*件/)[0];
  const range = included.match(/^依票種含 (?:(\d+(?:–\d+)?) 件)?/);
  const checkedCount =
    Number(included.match(/(?:含|免費|託運|^|第)\s*(\d+)\s*件/)?.[1]) || undefined;
  const hold = included.includes(' ／ ')
    ? '依航段'
    : (excluded(included) ??
      compact(checkedCount, weight(included), /總重|合計|combined|total/i.test(included)));
  const rangeWeight = weight(included);
  return {
    hand,
    hold: range
      ? range[1]
        ? range[1] + (rangeWeight ? ' × ' + rangeWeight : ' 件')
        : (rangeWeight ?? '依票種')
      : hold,
    reference: !!useKg || (!carry && hand !== '未提供') || checked.includes('（參考）'),
  };
}
