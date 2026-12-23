import { Armchair, UserRound } from 'lucide-react';
import type { CabinClass } from '../types/flight';
import { cabins } from '../utils/cabin';
import { FilterMenu } from './FilterMenu';

const adults = Array.from({ length: 9 }, (_, i) => ({ value: i + 1, text: (i + 1) + ' 位成人' }));
export function PassengerMenu({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return <FilterMenu label="乘客人數" icon={UserRound} chosen={value} choices={adults} onChoose={onChange} />;
}

const options = (Object.keys(cabins) as CabinClass[]).map((value) => ({ value, text: cabins[value] }));
export function CabinMenu({ label, value, mixed, segment, onChange }: {
  label: string;
  value: CabinClass;
  mixed?: string;
  segment?: boolean;
  onChange: (value: CabinClass) => void;
}) {
  return (
    <FilterMenu<CabinClass | 'mixed'>
      label={label}
      icon={segment ? undefined : Armchair}
      chosen={mixed ? 'mixed' : value}
      choices={mixed ? [{ value: 'mixed', text: mixed, disabled: true }, ...options] : options}
      onChoose={(next) => { if (next !== 'mixed') onChange(next); }}
    />
  );
}
