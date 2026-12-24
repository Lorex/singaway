import type { ReactNode } from 'react';
import { useTip } from './useTip';

export function TipHeading({ title, context }: { title: string; context: string }) {
  return (
    <span className="tip-heading">
      <b>{title}</b>
      {context && <span>{context}</span>}
    </span>
  );
}

export function HoverInfo({
  className,
  tipClassName,
  label,
  title,
  context,
  children,
  content,
}: {
  className: string;
  tipClassName?: string;
  label: string;
  title: string;
  context: string;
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
        <div {...tip} className={'popover info-tip ' + (tipClassName ?? className + '-tip')}>
          <TipHeading title={title} context={context} />
          {content}
        </div>
      )}
    </div>
  );
}
