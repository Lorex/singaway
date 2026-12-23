import type { BookingOption, BookingOptionsResponse, FlightOffer } from '../types/flight';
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
) {
  function forLeg(direction: Direction) {
    const common = commonTerms(currency, policy, direction);
    const checked = ticket.checked ? ticket : common;
    return {
      carry: baggageText(ticket.carry || common.carry, currency),
      checked: baggageText(checked.checked, currency),
      weight: checked.weight,
      bagFee: checked.bagFee,
    };
  }
  const departing = forLeg('departing');
  const returning = forLeg('returning');
  function field(key: keyof typeof departing) {
    if (side === 'departing' || departing[key] === returning[key]) return departing[key];
    if (side === 'returning') return returning[key];
    return '去程 ' + (departing[key] || 'N/A') + ' ／ 回程 ' + (returning[key] || 'N/A');
  }
  return {
    隨身行李: field('carry'),
    託運行李: field('checked'),
    託運限重: field('weight'),
    託運費: field('bagFee'),
  };
}

export function baggageSummary(
  offer: Pick<FlightOffer, 'currency' | 'extensions' | 'segments'>,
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
    const rule = ticket ? fareTerms(ticket) : terms();
    const checked = baggageText(rule.checked, currency);
    const carry = baggageText(rule.carry, currency);
    return { checked, carry: carry === checked ? '' : carry };
  }

  const policy = commonTerms(currency, quotes?.baggagePolicies, direction);
  const search = terms(offer.extensions);
  const segments = offer.segments.map((s) => terms(s.extensions));
  function describe(kind: 'checked' | 'carry') {
    if (policy[kind]) return baggageText(policy[kind], currency);
    const parts = segments.map((s) => baggageText(s[kind], currency));
    if (parts.some(Boolean)) {
      if (new Set(parts).size === 1) return parts[0];
      return parts
        .map((part, i) => offer.segments[i].flightNumber + ' ' + (part || '未提供'))
        .join(' ／ ');
    }
    return baggageText(search[kind], currency);
  }
  const checked = describe('checked');
  const carry = describe('carry');
  return { checked, carry: carry === checked ? '' : carry };
}
