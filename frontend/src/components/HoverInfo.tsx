import type { ReactNode } from 'react';
import { useTip } from './useTip';

export function HoverInfo({
  className,
  tipClassName,
  label,
  children,
  content,
}: {
  className: string;
  tipClassName?: string;
  label: string;
  children: ReactNode;
  content: ReactNode;
}) {
  const { open, anchor, tip, description } = useTip<HTMLButtonElement, HTMLDivElement>();
  return (
    <div className={className + '-anchor'}>
      <button
        ref={anchor}
        className={className}
        type="button"
        aria-label={label}
        aria-describedby={description}
        aria-expanded={open}
      >
        {children}
      </button>
      {open && (
        <div {...tip} className={'popover ' + (tipClassName ?? className + '-tip')}>
          {content}
        </div>
      )}
    </div>
  );
}
