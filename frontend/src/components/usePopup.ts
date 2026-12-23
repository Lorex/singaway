import { useLayoutEffect, useRef, type RefObject } from 'react';

const layers: HTMLElement[] = [];

/** Use the browser's top layer to escape scrolling columns without changing DOM/tab order. */
export function usePopup(
  open: boolean,
  anchor: RefObject<HTMLElement | null>,
  panel: RefObject<HTMLElement | null>,
  dismiss: () => void,
  align: 'start' | 'end' | 'tip' = 'start',
) {
  const close = useRef(dismiss);
  useLayoutEffect(() => { close.current = dismiss; });
  useLayoutEffect(() => {
    const target = anchor.current?.closest('button') ?? anchor.current;
    const box = panel.current;
    if (!open || !target || !box) return;
    // Settings can contain a second layer (currency or provider).
    const active = layers.at(-1);
    if (active && !active.contains(target)) active.dispatchEvent(new Event('dismiss-popup'));
    layers.push(box);
    box.showPopover();

    function place() {
      const rect = (target!.closest('.field') ?? target!).getBoundingClientRect();
      const el = box!;
      const viewport = window.visualViewport;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const height = viewport?.height ?? innerHeight;
      const gap = parseFloat(getComputedStyle(el).getPropertyValue('--panel-gap'));
      el.style.setProperty('--available-width', Math.max(0, width - 2 * gap) + 'px');
      const below = height + y - rect.bottom - 2 * gap;
      const above = rect.top - y - 2 * gap;
      const up = below < Math.min(el.scrollHeight + 2, 420) && above > below;
      const side = align === 'tip' && target!.closest('.sidebar')?.getBoundingClientRect();
      const beside = side && side.left - x > el.offsetWidth + 2 * gap;
      el.style.setProperty('--available-height', Math.max(0, beside ? height - 2 * gap : up ? above : below) + 'px');
      const left = beside ? side.left - el.offsetWidth - gap :
        align === 'end' ? rect.right - el.offsetWidth : rect.left;
      const top = beside ? rect.top : up ? rect.top - gap - el.offsetHeight : rect.bottom + gap;
      el.style.left = Math.max(x + gap, Math.min(left, x + width - el.offsetWidth - gap)) + 'px';
      el.style.top = Math.max(y + gap, Math.min(top, y + height - el.offsetHeight - gap)) + 'px';
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(target);
    observer.observe(box);
    const outside = (e: Event) => {
      const node = e.target as Node;
      // The outbound and return fields share a calendar.
      if (!box.contains(node) && !(target.closest('.dates') ?? target).contains(node)) close.current();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || layers.at(-1) !== box) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close.current();
      if (align !== 'tip') anchor.current?.focus({ preventScroll: true });
    };
    const dismissPopup = () => close.current();
    const scroll = (e: Event) => {
      if (box.contains(e.target as Node)) return;
      const rect = target.getBoundingClientRect();
      if (align === 'tip' || rect.bottom < 0 || rect.top > innerHeight) close.current();
      else place();
    };
    box.addEventListener('dismiss-popup', dismissPopup);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('keydown', escape, true);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    return () => {
      layers.splice(layers.indexOf(box), 1);
      observer.disconnect();
      if (box.matches(':popover-open')) box.hidePopover();
      box.removeEventListener('dismiss-popup', dismissPopup);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('keydown', escape, true);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
    };
  }, [open, anchor, panel, align]);
}
