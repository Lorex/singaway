import { Backpack, BaggageClaim, Luggage } from 'lucide-react';
import { isPoor } from '../utils/flightServices';
import type { QuoteGuide } from '../utils/baggageGuide';
import {
  cabinAllowance,
  compactBaggage,
  dimensions,
  faresWithBags,
  referenceFields,
} from '../utils/baggageGuide';

export function BaggageInfo({
  carry,
  checked,
  guide,
  handLabel,
  status = '未提供',
}: {
  carry: string;
  checked: string;
  guide?: QuoteGuide;
  handLabel?: string;
  status?: string;
}) {
  const details = referenceFields(guide);
  const { hand, hold } = compactBaggage(carry, checked, guide);
  const checkedLabel = checked ? hold : status;
  // One line for each fare that has its own allowance.
  const fares = checked.startsWith('依票種含')
    ? (cabinAllowance(guide)?.detail ?? [])
    : faresWithBags(checked, guide);
  const rows = [
    {
      icon: Backpack,
      title: '個人物品',
      value: details.personalAllowance || (carry === '僅含個人物品' ? '已含' : '未提供'),
      detail: details.personalSize,
    },
    {
      icon: Luggage,
      title: '手提行李',
      value: handLabel ?? hand,
      detail: dimensions(guide?.carryCm, guide?.carryLinearCm),
      terms: (handLabel === '依航段' || hand === '需加購' || hand === '未提供' || carry.includes('、')) && carry,
    },
    {
      icon: BaggageClaim,
      title: '託運行李',
      value: checkedLabel,
      detail: hold !== '不含' && details.size,
      fares,
      terms: fares.length
        ? !checked.startsWith('依票種含') && details.fee && '加購首件 ' + details.fee
        : checked
          ? (['需加購', '依航段', '未提供'].includes(hold) || checked.includes('、')) &&
            checked
          : [details.fee && '首件 ' + details.fee, guide?.secondBag && '第二件 ' + guide.secondBag]
              .filter(Boolean)
              .join(' · '),
    },
  ];
  return (
    <section className="bag-info">
      {rows.map(({ icon: Icon, title, value, detail, fares, terms }) => (
        <div className="bag-rule" key={title}>
          <Icon size={15} aria-hidden="true" />
          <span>{title}</span>
          <b className={isPoor(value) ? 'is-poor' : undefined}>{value}</b>
          {detail && <small>{detail}</small>}
          {!!fares?.length && (
            <small className="fare-terms-label">
              {checked.startsWith('依票種含') ? '各票種額度' : '其他票種的託運額度'}
            </small>
          )}
          {fares?.map(({ name, allowance }) => (
            <small className="bag-fare" key={name}>
              <span>{name}</span>
              {allowance && <span>{allowance}</span>}
            </small>
          ))}
          {terms && <small>{terms}</small>}
        </div>
      ))}
      {guide?.marketingMismatch && (
        <p>平台銷售班號不同，以上額度以實際票面為準。</p>
      )}
      {guide?.notes && <p>{guide.notes}</p>}
    </section>
  );
}
