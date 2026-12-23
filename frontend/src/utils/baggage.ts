import type { BookingOptionsResponse, FlightOffer } from '../types/flight';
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
  const policy = commonTerms(currency, quotes?.baggagePolicies, direction);
  const search = terms(offer.extensions);
  const segments = offer.segments.map((s) => terms(s.extensions));
  const rows = (quotes?.options ?? []).flatMap((option, index) => {
    const ticket = option.tickets ? direction && option.tickets[direction] : option;
    if (!ticket) return [];
    const rule = fareTerms(ticket);
    const checked = baggageText(rule.checked || policy.checked, currency);
    const carry = baggageText(rule.carry || policy.carry, currency);
    return [
      {
        title: ticket.optionTitle || '方案 ' + (index + 1),
        price: option.price,
        checked,
        carry: carry === checked ? '' : carry,
      },
    ];
  });

  function describe(kind: 'checked' | 'carry') {
    const rules = new Set(rows.map((row) => row[kind]));
    if (rules.size > 1) return null;
    if (rows[0]?.[kind]) return rows[0][kind];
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
  // null means the rule belongs in the fare rows, '' means no data was supplied.
  const checked = describe('checked');
  const carry = describe('carry');
  const varied = checked === null || carry === null;
  return {
    checked,
    carry: carry !== null && carry === checked ? '' : carry,
    fares: varied ? rows : [],
  };
}
