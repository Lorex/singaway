import type { BookingTicket } from '../types/flight';

const policyPatterns = {
  carry: /隨身|手提|登機行李|carry[- ]?on|cabin bag|hand luggage|personal item/i,
  checked: /[託托]運|checked[- ]?(?:bag|luggage)|hold bag|check[- ]in (?:bag|luggage)/i,
  seat: /選位|選座|選擇座位|座位選擇|指定座位|座位預選|劃位|seat (?:selection|assignment|choice|reservation|fee)|choose.*seat/i,
  change: /改票|改期|更改|變更|改簽|chang(?:e|ing)|reschedul/i,
  refund: /退票|退款|退費|取消|refund|cancel/i,
};
export function isBaggageRule(text: string) {
  return policyPatterns.checked.test(text) || policyPatterns.carry.test(text);
}

function checkedWeights(text: string) {
  return [...text.matchAll(/\d+(?:[.,]\d+)?\s*(?:kg|公斤|千克|磅|lbs?)/gi)].map((match) => {
    const before = text.slice(0, match.index);
    const after = text.slice(match.index! + match[0].length);
    if (
      /(?:每件|單件|per (?:bag|piece)|each)[^\d，,]*$|\d+\s*[x×]\s*$/i.test(before) ||
      /^\s*(?:each|per (?:bag|piece)|[／/]\s*件)/i.test(after)
    )
      return '每件 ' + match[0];
    if (
      /(?:總共|總重|總計|合計|共|total|combined)[^\d，,]*$/i.test(before) ||
      /^\s*(?:in total|total|combined)/i.test(after)
    )
      return '總重 ' + match[0];
    return match[0];
  });
}

type Policy = keyof typeof policyPatterns;
const keys = Object.keys(policyPatterns) as Policy[];

function unique(values: (string | undefined)[]) {
  return [...new Set(values.filter(Boolean))].join(' / ');
}

// A number may be a piece count or weight. Only use an explicit monetary
// amount or the provider's "1st checked bag: 99" and "選位費：350" forms.
function fee(text: string, currency: string): string | undefined {
  const money = text.match(
    /(?:NT\$|US\$|HK\$|[$€£¥]|\b(?:TWD|USD|JPY|EUR|HKD|SGD))\s*\d[\d,.]*(?:\s*[-–~至]\s*\d[\d,.]*)?|\d[\d,.]*\s*(?:元|圓|TWD|USD|JPY|EUR|HKD|SGD)/i,
  );
  if (money) return money[0];
  const amount = text.match(
    /(?:bag|行李|[）)]|費|fee)\s*[:：]\s*(\d[\d,.]*(?:\s*[-–~至]\s*\d[\d,.]*)?)\s*$/i,
  );
  if (amount) return currency + ' ' + amount[1];
  if (/不含|未含|不免費|另計|付費|not (?:free|included)|no free|for a fee|not included/i.test(text))
    return;
  if (
    /免費|免收費|不另收費|\bfree\b|\bincluded\b|^(?:依票價)?含\s*(?:\d+\s*件)?[託托]運/i.test(text)
  )
    return '免費';
}

export function fareTerms(
  ticket: Pick<BookingTicket, 'currency' | 'baggagePrices' | 'extensions'>,
) {
  const terms = [...new Set([...ticket.baggagePrices, ...(ticket.extensions ?? [])])];
  const buckets: Record<Policy | 'other', string[]> = {
    carry: [],
    checked: [],
    seat: [],
    change: [],
    refund: [],
    other: [],
  };
  const weights: string[] = [];
  const bagFees: (string | undefined)[] = [];
  const seatFees: (string | undefined)[] = [];
  const clauses = terms.flatMap((text) => {
    if (!policyPatterns.carry.test(text) || !policyPatterns.checked.test(text)) return [text];
    const parts = text.split(/[,，;；、]|\s+and\s+/i).map((part) => part.trim());
    return parts.every(isBaggageRule) ? parts : [text];
  });
  for (const text of clauses) {
    if (!text || /碳排|二氧化碳|排放量|溫室氣體|CO[2₂]|emission|carbon/i.test(text)) continue;
    if (
      /^(?:no (?:free )?(?:bags|baggage)(?: included)?|personal item only|不含行李|無免費行李|僅含個人物品)$/i.test(
        text,
      )
    ) {
      buckets.carry.push(/personal|個人物品/i.test(text) ? '僅含個人物品' : '不含免費手提行李');
      buckets.checked.push('不含免費託運行李');
      continue;
    }
    if (/^(?:carry[- ]on only|僅含隨身行李)$/i.test(text)) {
      buckets.carry.push('含隨身行李');
      buckets.checked.push('不含託運行李');
      continue;
    }
    const found = keys.filter((key) => policyPatterns[key].test(text));
    if (!found.length) buckets.other.push(text);
    for (const key of found) buckets[key].push(text);
    // Do not assign a charge or allowance to the wrong service in a combined rule.
    if (found.length !== 1) {
      // Only split independent clauses where each service is explicitly named.
      if (found.includes('checked')) {
        for (const part of text.split(/[,，;；、]|\s+and\s+/i)) {
          if (
            part === text ||
            !policyPatterns.checked.test(part) ||
            keys.some((key) => key !== 'checked' && policyPatterns[key].test(part))
          )
            continue;
          weights.push(...checkedWeights(part));
          bagFees.push(fee(part, ticket.currency));
        }
      }
      continue;
    }
    if (found[0] === 'checked') {
      weights.push(...checkedWeights(text));
      bagFees.push(fee(text, ticket.currency));
    }
    if (found[0] === 'seat') seatFees.push(fee(text, ticket.currency));
  }
  return {
    carry: unique(buckets.carry),
    checked: unique(buckets.checked),
    weight: unique(weights),
    bagFee: unique(bagFees),
    seat: unique(buckets.seat),
    seatFee: unique(seatFees),
    change: unique(buckets.change),
    refund: unique(buckets.refund),
    other: unique(buckets.other),
  };
}
