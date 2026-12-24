import { useEffect, useId, useRef, useState } from 'react';
import { usePopup } from './usePopup';

/** Preview on hover or focus. A pinned preview stays put while the pointer crosses other rows. */
export function useTip<T extends HTMLElement, P extends HTMLElement>(enabled = true) {
  const id = useId();
  const anchor = useRef<T>(null);
  const panel = useRef<P>(null);
  const [mode, setMode] = useState<'preview' | 'pinned'>();
  const timer = useRef<number>(undefined);
  const dismiss = () => {
    clearTimeout(timer.current);
    setMode(undefined);
  };
  const open = !!mode && enabled;
  const leave = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => setMode((old) => old === 'preview' ? undefined : old), 220,
    );
  };
  usePopup(open, anchor, panel, dismiss, 'tip');
  useEffect(() => {
    const target = anchor.current;
    if (!target || !enabled) {
      setMode(undefined);
      return;
    }
    const button: HTMLElement = target.closest('button') ?? target;
    const enter = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!document.querySelector('.popover:popover-open:is(:not([role="tooltip"]), [data-pinned])'))
          setMode((old) => old ?? 'preview');
      }, 150);
    };
    const focus = () => {
      if (button.matches(':focus-visible')) setMode('preview');
    };
    const toggle = () => {
      clearTimeout(timer.current);
      // A price inside a booking button only previews. The button owns the action.
      if (button !== target) {
        setMode(undefined);
        return;
      }
      setMode((old) => old === 'pinned' ? undefined : 'pinned');
    };
    const navigate = (e: KeyboardEvent) => {
      const box = panel.current;
      if (!box || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (box.scrollHeight <= box.clientHeight) return;
      if (e.key === 'PageUp' || e.key === 'PageDown') {
        e.preventDefault();
        box.scrollBy(0, (box.clientHeight - 32) * (e.key === 'PageDown' ? 1 : -1));
      }
    };
    button.addEventListener('focus', focus);
    button.addEventListener('pointerenter', enter);
    button.addEventListener('pointerleave', leave);
    button.addEventListener('click', toggle);
    button.addEventListener('keydown', navigate);
    return () => {
      clearTimeout(timer.current);
      button.removeEventListener('focus', focus);
      button.removeEventListener('pointerenter', enter);
      button.removeEventListener('pointerleave', leave);
      button.removeEventListener('click', toggle);
      button.removeEventListener('keydown', navigate);
    };
  }, [enabled]);
  return {
    open, anchor, dismiss,
    tip: {
      id, ref: panel, popover: 'manual' as const, role: 'tooltip',
      'data-pinned': mode === 'pinned' ? '' : undefined,
      onPointerEnter: () => clearTimeout(timer.current),
      onPointerLeave: leave,
    },
    description: open ? id : undefined,
  };
}
