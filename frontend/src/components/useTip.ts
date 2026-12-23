import { useEffect, useId, useRef, useState } from 'react';
import { usePopup } from './usePopup';

/** Hover/focus previews can be pinned with a click or tap. */
export function useTip<T extends HTMLElement, P extends HTMLElement>(enabled = true) {
  const id = useId();
  const anchor = useRef<T>(null);
  const panel = useRef<P>(null);
  const [mode, setMode] = useState<'preview' | 'pinned'>();
  const timer = useRef<number>(undefined);
  const dismiss = () => setMode(undefined);
  const open = !!mode && enabled;
  usePopup(open, anchor, panel, dismiss, 'tip');
  useEffect(() => {
    const target = anchor.current;
    if (!target || !enabled) return;
    const button: HTMLElement = target.closest('button') ?? target;
    const enter = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(timer.current);
      if (!document.querySelector('.popover:popover-open:not([role="tooltip"])'))
        setMode((old) => old ?? 'preview');
    };
    const leave = () => {
      timer.current = window.setTimeout(() => setMode((old) => old === 'preview' ? undefined : old), 150);
    };
    const focus = () => {
      if (button.matches(':focus-visible')) setMode('preview');
    };
    const toggle = () => setMode((old) => old === 'pinned' ? undefined : 'pinned');
    button.addEventListener('focus', focus);
    button.addEventListener('pointerenter', enter);
    button.addEventListener('pointerleave', leave);
    button.addEventListener('click', toggle);
    return () => {
      clearTimeout(timer.current);
      button.removeEventListener('focus', focus);
      button.removeEventListener('pointerenter', enter);
      button.removeEventListener('pointerleave', leave);
      button.removeEventListener('click', toggle);
    };
  }, [enabled]);
  return {
    open, anchor, dismiss,
    tip: {
      id, ref: panel, popover: 'manual' as const, role: 'tooltip',
      onPointerEnter: () => clearTimeout(timer.current),
      onPointerLeave: () => { if (mode === 'preview') dismiss(); },
    },
    description: open ? id : undefined,
  };
}
