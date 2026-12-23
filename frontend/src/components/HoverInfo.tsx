import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function HoverInfo({
  className,
  tipClassName,
  buttonClassName,
  onActivate,
  label,
  children,
  content,
}: {
  className: string;
  tipClassName?: string;
  buttonClassName?: string;
  onActivate?: () => void;
  label: string;
  children: ReactNode;
  content: ReactNode;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open || !button.current || !panel.current) return;
    const anchor = button.current;
    const tip = panel.current;
    const rect = anchor.getBoundingClientRect();
    tip.style.maxHeight = '';
    const sidebar = anchor.closest('.sidebar')?.getBoundingClientRect();
    // Keep adjacent itinerary and fare rows reachable when the cursor moves vertically.
    if (sidebar && sidebar.left > tip.offsetWidth + 16) {
      tip.style.maxHeight = Math.max(64, innerHeight - 16) + 'px';
      tip.style.top = Math.max(8, Math.min(rect.top, innerHeight - tip.offsetHeight - 8)) + 'px';
      tip.style.left = sidebar.left - tip.offsetWidth - 8 + 'px';
    } else {
      const above =
        rect.bottom + tip.offsetHeight + 12 > innerHeight && rect.top > innerHeight - rect.bottom;
      tip.style.maxHeight = Math.max(64, (above ? rect.top : innerHeight - rect.bottom) - 12) + 'px';
      tip.style.top = Math.max(6, above ? rect.top - tip.offsetHeight : rect.bottom) + 'px';
      tip.style.left = Math.max(8, Math.min(rect.left - 12, innerWidth - tip.offsetWidth - 8)) + 'px';
    }
    tip.style.pointerEvents = sidebar && tip.scrollHeight <= tip.clientHeight ? 'none' : '';
    const dismiss = () => setOpen(false);
    const outside = (e: Event) => {
      if (!anchor.contains(e.target as Node) && !tip.contains(e.target as Node)) dismiss();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('resize', dismiss);
    document.addEventListener('scroll', outside, true);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('resize', dismiss);
      document.removeEventListener('scroll', outside, true);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, content]);

  return (
    <div
      className={className + '-anchor'}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setOpen(false);
      }}
    >
      <button
        ref={button}
        className={buttonClassName ?? className}
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') setOpen(true);
        }}
        onFocus={(e) => {
          if (e.target.matches(':focus-visible')) setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          if (onActivate) {
            setOpen(false);
            onActivate();
            return;
          }
          if (
            e.detail === 0 ||
            (e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType === 'touch')
          )
            setOpen((v) => !v);
          else setOpen(true);
        }}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div className={tipClassName ?? className + '-tip'} id={id} role="tooltip" ref={panel}>
            {content}
          </div>,
          document.body,
        )}
    </div>
  );
}
