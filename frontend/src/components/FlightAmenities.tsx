import { HoverInfo } from './HoverInfo';
import { Armchair, Luggage, MonitorPlay, Plug, Smartphone, Utensils, Wifi } from 'lucide-react';
import type { FlightOffer } from '../types/flight';
import { cabinSummary } from '../utils/cabin';
import { isPoor, servicesByFlight, type ServiceKind } from '../utils/flightServices';

export const serviceIcons = {
  meal: Utensils,
  video: MonitorPlay,
  stream: Smartphone,
  power: Plug,
  wifi: Wifi,
  seat: Armchair,
  luggage: Luggage,
};

type Service = ReturnType<typeof servicesByFlight>['shared'][number];

function ServiceList({ items }: { items: Service[] }) {
  return (
    <ul>
      {items.map((item) => {
        const Icon = serviceIcons[item.kinds[0]];
        return (
          <li key={item.text} className={isPoor(item.text) ? 'is-poor' : undefined}>
            {Icon && <Icon size={15} aria-hidden="true" />}
            <span>{item.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function FlightAmenities({ offer, name }: { offer: FlightOffer; name: string }) {
  const { segments } = offer;
  const { flights, shared } = servicesByFlight(offer);
  const items = [...flights.flat(), ...shared];
  const kinds = (Object.keys(serviceIcons) as ServiceKind[]).filter((kind) =>
    items.some(
      (item) => item.kinds.includes(kind) && !/不含|不供|^未提供|^無|^no /i.test(item.text),
    ),
  );

  if (!kinds.length) return null;
  return (
    <HoverInfo
      className="amenity-icons"
      label={name + ' 機上服務'}
      title="機上服務"
      context={[name, segments.length === 1 && segments[0].flightNumber, cabinSummary(segments)]
        .filter(Boolean).join(' · ')}
      content={
        segments.length === 1 ? (
          <ServiceList items={[...flights[0], ...shared]} />
        ) : (
          <>
            {flights.map((items, i) => (
              <section key={i}>
                <div className="tip-leg">
                  <b>{segments[i].flightNumber || '第 ' + (i + 1) + ' 段'}</b>
                  <span>{segments[i].originCode} → {segments[i].destinationCode}</span>
                </div>
                {items.length ? (
                  <ServiceList items={items} />
                ) : (
                  <p>{shared.length ? '僅列全程共通服務' : '未提供服務資訊'}</p>
                )}
              </section>
            ))}
            {!!shared.length && (
              <section>
                <div className="tip-leg"><b>全程</b></div>
                <ServiceList items={shared} />
              </section>
            )}
          </>
        )
      }
    >
      {kinds.map((kind) => {
        const Icon = serviceIcons[kind];
        const poor = items.some((item) => item.kinds.includes(kind) && isPoor(item.text));
        return (
          <Icon
            key={kind}
            className={poor ? 'is-poor' : undefined}
            size={14}
            aria-hidden="true"
          />
        );
      })}
    </HoverInfo>
  );
}
