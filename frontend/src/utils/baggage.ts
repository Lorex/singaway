import type {
  BaggageGuide,
  BookingOption,
  BookingOptionsResponse,
  BookingTicket,
  FlightOffer,
  TripType,
} from '../types/flight';
import { checkedAllowance, compactBaggage, eligibleGuide, referenceFields } from './baggageGuide';
import { fareTerms } from './fareTerms';
import { serviceText } from './flightServices';

export function baggageText(value: string, currency: string) {
  return value
    .split(' / ')
    .map(serviceText)
    .map((text) =>
      text
        .replace(/^依票價含 /, '已含 ')
        .replace(
          /^(第 \d+ 件託運行李(?:（[^）]+）)?)：(\d+)$/,
          (_, bag, amount) =>
            bag + ' 另付 ' + currency + ' ' + Number(amount).toLocaleString('zh-TW'),
        )
        .replace(/^(第 \d+ 件託運行李(?:（[^）]+）)?)：(?=\d)/, '$1 另付 ' + currency + ' '),
    )
    .join('、');
}

type Direction = 'departing' | 'returning';
export type BaggageGuides = Partial<Record<Direction, BaggageGuide>> & {
  multi?: (BaggageGuide | undefined)[];
};
type Policy = BookingOptionsResponse['baggagePolicies'];
type Terms = ReturnType<typeof fareTerms>;

function commonTerms(currency: string, policy: Policy, direction?: Direction) {
  const general = fareTerms({ currency, baggagePrices: policy?.together ?? [] });
  const leg = fareTerms({ currency, baggagePrices: direction ? (policy?.[direction] ?? []) : [] });
  return { ...(leg.checked ? leg : general), carry: leg.carry || general.carry };
}

export function comparisonBaggage(
  ticket: Terms,
  currency: string,
  policy: Policy,
  side?: Direction,
  guides?: BaggageGuides,
  quote?: BookingTicket,
) {
  function forLeg(candidate?: BaggageGuide, direction?: Direction) {
    const common = commonTerms(currency, policy, direction);
    const guide = eligibleGuide(candidate, quote);
    const checked = checkedAllowance(ticket.checked ? ticket : common, guide, quote);
    const reference = referenceFields(guide);
    return {
      ...reference,
      fee: checked.checked ? '' : reference.fee,
      carry: baggageText(ticket.carry || common.carry, currency),
      checked: baggageText(checked.checked, currency).replace(
        /^(?:最低票種)?不含(?:免費)?託運行李(?=$|（參考）$)/,
        '無',
      ),
      weight: checked.weight,
      bagFee: checked.bagFee,
    };
  }
  const multi = guides?.multi;
  const parts =
    multi?.length && !side
      ? multi.map((guide, i) => ({ label: '第 ' + (i + 1) + ' 段', value: forLeg(guide) }))
      : (side ? [side] : (['departing', 'returning'] as const)).map((dir: Direction) => ({
          label: dir === 'departing' ? '去程' : '回程',
          value: forLeg(
            multi?.length === 2 ? multi[dir === 'departing' ? 0 : 1] : guides?.[dir],
            dir,
          ),
        }));
  function field(key: keyof ReturnType<typeof forLeg>) {
    const first = parts[0].value[key];
    if (parts.every((part) => part.value[key] === first)) return first;
    return parts.map(({ label, value }) => label + ' ' + (value[key] || 'N/A')).join(' ／ ');
  }
  return {
    隨身行李: field('carry'),
    託運行李: field('checked'),
    託運限重: field('weight'),
    託運費: field('bagFee'),
    隨身行李參考: field('cabin'),
    個人物品參考: field('personal'),
    託運尺寸參考: field('size'),
    首件費用參考: field('fee'),
  };
}

function ticketBaggage(ticket?: BookingTicket, candidate?: BaggageGuide) {
  if (!ticket) return { checked: '', carry: '' };
  const terms = fareTerms(ticket);
  const guide = eligibleGuide(candidate, ticket);
  const allowance = checkedAllowance(terms, guide, ticket);
  const checked = baggageText(allowance.checked, ticket.currency);
  const carry = baggageText(terms.carry, ticket.currency);
  return { checked, carry: carry === checked ? '' : carry, ...(guide && { guide }) };
}

// Compare like units only. A missing weight or a range between fares isn't a confirmed discrepancy.
export function allowanceDiffers(values: string[]) {
  const known = values.filter((v) => !v.includes('–'));
  const counts = known.map((v) => v.match(/^(\d+) (?:件|×)/)?.[1]).filter(Boolean);
  const weights = known.filter((v) => v.includes('kg'));
  const perPiece = weights.filter((v) => v.includes('×'));
  const totals = weights.filter((v) => !v.includes('×')).map((v) => v.split('共 ').at(-1));
  return [counts, perPiece, totals].some((group) => new Set(group).size > 1);
}

export function vendorBaggage(option: BookingOption, trip: TripType, guides: BaggageGuides = {}) {
  function leg(label: string, ticket?: BookingTicket, candidate?: BaggageGuide) {
    const { carry, checked, guide } = ticketBaggage(ticket, candidate);
    return {
      ...compactBaggage(carry, checked, guide),
      label,
      details: [{ label, carry, checked, guide }],
    };
  }
  const multi = trip === 'multi_city';
  if (trip === 'one_way' && !option.tickets) return [leg('單程', option, guides.departing)];
  const labels = multi ? ['第 1 段', '第 2 段'] : ['去程', '回程'];
  const legs =
    multi && guides.multi?.length && !option.tickets
      ? guides.multi.map((guide, i) => leg('第 ' + (i + 1) + ' 段', option, guide))
      : (['departing', 'returning'] as const).map((dir, i) =>
          leg(
            labels[i],
            option.tickets ? option.tickets[dir] : option,
            guides.multi?.length === 2 ? guides.multi[i] : guides[dir],
          ),
        );
  const [first] = legs;
  if (legs.every((item) => item.hand === first.hand && item.hold === first.hold)) {
    return [
      {
        ...first,
        label: multi ? '全程' : '來回',
        reference: legs.some((item) => item.reference),
        details: legs.flatMap((item) => item.details),
      },
    ];
  }
  return legs;
}

export function baggageSummary(
  offer: Pick<FlightOffer, 'currency' | 'extensions' | 'segments' | 'baggageGuide'>,
  quotes?: BookingOptionsResponse,
  direction?: Direction,
) {
  const { currency } = offer;
  const terms = (baggagePrices: string[] = []) => fareTerms({ currency, baggagePrices });
  // Compare the full itinerary price, then read just this leg of the winning ticket.
  // A route-level allowance can contradict an individual seller's terms.
  const lowest = quotes?.options.reduce<BookingOption | undefined>((best, option) => {
    if (option.price === null || option.currency !== currency) return best;
    return option.price < (best?.price ?? Infinity) ? option : best;
  }, undefined);
  if (lowest) {
    const ticket = lowest.tickets ? direction && lowest.tickets[direction] : lowest;
    return ticketBaggage(ticket, offer.baggageGuide);
  }

  const policy = commonTerms(currency, quotes?.baggagePolicies, direction);
  const search = terms(offer.extensions);
  const segments = offer.segments.map((s) => terms(s.extensions));
  function describe(kind: 'checked' | 'carry') {
    const label = (rule: Terms) =>
      baggageText(
        kind === 'carry' ? rule.carry : checkedAllowance(rule, offer.baggageGuide).checked,
        currency,
      );
    if (policy[kind]) return label(policy);
    const parts = segments.map((segment) => (segment[kind] ? label(segment) : ''));
    if (parts.some(Boolean)) {
      if (new Set(parts).size === 1) return parts[0];
      return parts
        .map((part, i) => '第 ' + (i + 1) + ' 段 ' + (part || '未提供'))
        .join(' ／ ');
    }
    return label(search);
  }
  const checked = describe('checked');
  const carry = describe('carry');
  const guide = eligibleGuide(offer.baggageGuide);
  return { checked, carry: carry === checked ? '' : carry, ...(guide && { guide }) };
}
