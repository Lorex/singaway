import type { SpecialBaggageRule, SpecialBaggage } from '../types/flight';

// The order is what most travellers look for first.
const labels: Record<string, string> = {
  upcoming: '即將變更',
  route: '航線例外',
  aircraft: '機型限制',
  overweight: '超重',
  oversize: '超大行李',
  extra_piece: '加購與超件',
  infant: '嬰兒',
  child: '兒童',
  battery: '電池與行動電源',
  sports: '運動器材',
  instrument: '樂器',
  mobility: '輔具與醫療用品',
  restricted: '禁限物品',
  connection: '轉機與聯程',
  member: '會員',
  student: '學生',
  worker: '移工與海員',
  pet: '寵物',
  other: '其他',
};

export function specialGroups(rules: SpecialBaggageRule[]) {
  const order = Object.keys(labels);
  const groups = new Map<string, SpecialBaggageRule[]>();
  for (const rule of rules) {
    const key = labels[rule.category] ? rule.category : 'other';
    groups.set(key, [...(groups.get(key) ?? []), rule]);
  }
  return [...groups]
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
    .map(([key, list]) => ({ label: labels[key], rules: list }));
}

/** Compare the actual clauses, including scope, dates, fees and sources, independent of order. */
export function policyKey(policy: SpecialBaggage) {
  const rules = policy.rules.map(({ category, title, text, fee, families, effectiveFrom, source }) =>
    JSON.stringify([category, title, text, fee, families?.slice().sort(), effectiveFrom, source]),
  );
  return JSON.stringify([policy.carrier, policy.policy, policy.notes, rules.sort()]);
}
