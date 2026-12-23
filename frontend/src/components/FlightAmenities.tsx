import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Armchair, Luggage, MonitorPlay, Plug, Smartphone, Utensils, Wifi } from 'lucide-react';
import type { FlightOffer } from '../types/flight';
import { flightServices, type ServiceKind } from '../utils/flightServices';

export const serviceIcons = {
  meal: Utensils,
  video: MonitorPlay,
  stream: Smartphone,
  power: Plug,
  wifi: Wifi,
  seat: Armchair,
  luggage: Luggage,
};

const cabinNames: Record<string, string> = {
  economy: '經濟艙',
  premium_economy: '豪華經濟艙',
  business: '商務艙',
  first: '頭等艙',
  first_class: '頭等艙',
};

export function FlightAmenities({ offer, name }: { offer: FlightOffer; name: string }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const items = flightServices(offer);
  const kinds = (Object.keys(serviceIcons) as ServiceKind[]).filter((kind) =>
    items.some(
      (item) => item.kinds.includes(kind) && !/不含|不供|未提供|^無|^no /i.test(item.text),
    ),
  );
  const cabins = [
    ...new Set(
      offer.segments
        .map((s) => s.travelClass)
        .filter(Boolean)
        .map((c) => cabinNames[c!.toLowerCase().replaceAll(' ', '_')] || c),
    ),
  ];

  useLayoutEffect(() => {
    if (!open || !button.current || !panel.current) return;
    const anchor = button.current;
    const tip = panel.current;
    const rect = anchor.getBoundingClientRect();
    const above =
      rect.bottom + tip.offsetHeight + 12 > innerHeight && rect.top > innerHeight - rect.bottom;
    tip.style.top = Math.max(6, above ? rect.top - tip.offsetHeight : rect.bottom) + 'px';
    tip.style.left = Math.max(8, Math.min(rect.left - 12, innerWidth - tip.offsetWidth - 8)) + 'px';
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
  }, [open]);

  if (!kinds.length) return null;
  return (
    <div
      className="amenities"
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setOpen(false);
      }}
    >
      <button
        ref={button}
        className="amenity-icons"
        type="button"
        aria-label={name + ' 機上服務'}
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
          if (
            e.detail === 0 ||
            (e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType === 'touch')
          )
            setOpen((v) => !v);
          else setOpen(true);
        }}
      >
        {kinds.map((kind) => {
          const Icon = serviceIcons[kind];
          return <Icon key={kind} size={14} aria-hidden="true" />;
        })}
      </button>
      {open &&
        createPortal(
          <div className="amenity-tip" id={id} role="tooltip" ref={panel}>
            <strong>
              {name} {cabins.join(' / ')}
            </strong>
            {items.map((item) => {
              const Icon = serviceIcons[item.kinds[0]];
              return (
                <div key={item.text}>
                  {Icon && <Icon size={15} aria-hidden="true" />}
                  <span>
                    {item.flights && item.flights + ' · '}
                    {item.text}
                  </span>
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
