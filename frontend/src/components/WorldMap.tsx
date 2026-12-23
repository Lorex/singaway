import { useModal } from './useModal';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Minus, Plus, Undo2, X } from 'lucide-react';
import {
  LngLatBounds,
  Map as MapView,
  setWorkerUrl,
  type GeoJSONSource,
  type PointLike,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { fetchAirportPositions, type AirportPosition } from '../api/client';
import { regions } from '../data/regions';
import type { TripType } from '../types/flight';
import { getAirportNameZh } from '../utils/format';
import { isArea, placeCodes, routeProblem, placeName, shortAirport as shortName } from '../utils/places';
import {
  changeType,
  clickAirport,
  maxLegs,
  nextFrom,
  routeStops,
  type Focus,
  type RouteDraft,
} from '../utils/routeDraft';
import { routeLine, tripLines, type MapLeg, type Place } from '../utils/worldMap';
import { tripNames } from './SearchForm';
import { airportLayers, dotLayers, mapStyle, rankFilter } from './mapStyle';

setWorkerUrl(workerUrl);

interface Props {
  legs: MapLeg[];
  tripType: TripType;
  /** What the first click does. */
  start: Focus;
  /** Only this leg may change. The others are shown for context. */
  only?: number;
  onApply: (legs: MapLeg[], tripType: TripType) => void;
  onClose: () => void;
}

const endNames = { origin: '出發地', destination: '目的地' };
const main = new Set(regions.flatMap((r) => r.main));
const known = new Set(regions.flatMap((r) => r.codes));
/** An airliner from above, pointing up, centred on 0,0. */
const planeShape =
  'M9 4v-2l-8-5V-8.5c0-.83-.45-1.5-1-1.5s-1 .67-1 1.5V-3l-8 5v2l8-2.5V7l-2 1.5V10l3-.9 3 .9V8.5L1 7V1.5z';
/** Longitudes count from the Atlantic, so that the Pacific is not split. */
const unsplit = (places: Place[]) =>
  places.map(({ lon, lat }) => ({ lat, lon: lon < -30 ? lon + 360 : lon }));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

export default function WorldMap({
  legs: current,
  tripType: startType,
  start,
  only,
  onApply,
  onClose,
}: Props) {
  const dialog = useModal();
  const container = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const map = useRef<MapView>(undefined);
  const drawRef = useRef(() => {});
  const [places, setPlaces] = useState<Map<string, AirportPosition>>();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<string>();
  // Every step is kept, so that a wrong click can be undone.
  const [steps, setSteps] = useState<RouteDraft[]>(() => [
    { tripType: startType, legs: current, focus: start },
  ]);
  const draft = steps.at(-1)!;
  const { tripType, legs, focus } = draft;
  const multi = tripType === 'multi_city';
  const from = nextFrom(draft);
  const step = (next: RouteDraft) => {
    if (next !== draft) setSteps([...steps, next]);
  };
  // The way back is drawn as a leg of its own.
  const roundTrip = tripType === 'round_trip';
  const trip =
    roundTrip && legs.length
      ? [legs[0], { origin: legs[0].destination, destination: legs[0].origin }]
      : legs;
  // A leg being chosen again disappears once its new departure is known.
  const redrawn = (index: number) =>
    !!draft.from && focus.kind === 'leg' && focus.leg === index;
  const lines = places ? tripLines(trip, (code) => places.get(code)).filter((l) => !redrawn(l.index)) : [];
  const stops = routeStops(draft);
  const kept = legs.flatMap((l, i) => (redrawn(i) ? [] : [l.origin, l.destination]));
  // An area has no pin of its own.
  const codes = [...new Set(draft.from ? [draft.from, ...kept] : kept)].filter((c) => !isArea(c));
  /** Pins stand on the outer side, away from the route. */
  const isLeft = (code: string) => {
    const lon = (c: string) => places?.get(c)?.lon ?? 0;
    const apart = (c: string) => ((lon(c) - lon(code) + 540) % 360) - 180;
    return codes.reduce((sum, c) => sum + apart(c), 0) > 0;
  };
  const tripKey = [draft.from, ...trip.map((l) => l.origin + l.destination)].join();
  const ends =
    focus.kind === 'trip'
      ? (legs[0] ?? { origin: draft.from, destination: undefined })
      : draft.from
        ? { origin: draft.from, destination: undefined }
        : legs[focus.leg];
  const problem = legs.map((l) => routeProblem(l.origin, l.destination)).find(Boolean);
  const choosing = focus.kind === 'end' ? focus.end : from ? 'destination' : 'origin';

  const shape = useRef({ trip, lines, codes, hover, from, focus, legs, places });
  shape.current = { trip, lines, codes, hover, from, focus, legs, places };
  const chooseRef = useRef<(code: string) => void>(undefined);
  chooseRef.current = (code) => {
    setHover(undefined);
    step(clickAirport(draft, code));
  };

  useEffect(() => {
    const request = new AbortController();
    fetchAirportPositions(request.signal)
      .then((airports) => {
        setPlaces(new Map(airports.map((a) => [a.code, a])));
        const view = new MapView({
          container: container.current!,
          style: mapStyle({
            type: 'FeatureCollection',
            features: airports.map(({ code, lon, lat, size }, order) => ({
              type: 'Feature',
              properties: {
                code,
                order,
                name: shortName(code),
                rank: main.has(code) ? 5 : known.has(code) ? 4 : size,
              },
              geometry: { type: 'Point', coordinates: [lon, lat] },
            })),
          }),
          center: [140, 22],
          zoom: 1.4,
          minZoom: 0.8,
          maxZoom: 10,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          fadeDuration: 220,
        });
        map.current = view;
        view.touchZoomRotate.disableRotation();
        view.keyboard.disableRotation();
        view.scrollZoom.setWheelZoomRate(1 / 300);
        const nearest = (point: { x: number; y: number }, reach: number) => {
          const box: [PointLike, PointLike] = [
            [point.x - reach, point.y - reach],
            [point.x + reach, point.y + reach],
          ];
          const away = (f: GeoJSON.Feature) => {
            const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
            const near = lng + Math.round((view.unproject([point.x, point.y]).lng - lng) / 360) * 360;
            const at = view.project([near, lat]);
            return Math.hypot(at.x - point.x, at.y - point.y);
          };
          const found = view.queryRenderedFeatures(box, { layers: dotLayers });
          return found.sort((a, b) => away(a) - away(b))[0]?.properties.code as string | undefined;
        };
        // Airports on the route have a pin instead of a dot, and can be chosen again.
        const pinned = (point: { x: number; y: number }, reach: number) => {
          const root = overlay.current!;
          const { left, top } = root.getBoundingClientRect();
          const within = (node: Element, margin: number) => {
            const box = node.getBoundingClientRect();
            return (
              point.x >= box.left - left - margin &&
              point.x <= box.right - left + margin &&
              point.y >= box.top - top - margin &&
              point.y <= box.bottom - top + margin
            );
          };
          // The last one is on top where two overlap.
          const pin = [...root.querySelectorAll<HTMLElement>('[data-pin]')]
            .filter((p) => within(p, 0))
            .at(-1);
          if (pin) return pin.dataset.pin;
          const ring = [...root.querySelectorAll<SVGElement>('[data-ring]')].find((r) =>
            within(r, reach - 6),
          );
          return ring?.dataset.ring;
        };
        /** The two ends of one leg must differ. */
        const allowed = (code?: string) => {
          const { from, focus } = shape.current;
          return focus.kind !== 'end' && code === from ? undefined : code;
        };
        view.on('mousemove', (e) => {
          const code = allowed(pinned(e.point, 9) ?? nearest(e.point, 9));
          view.getCanvas().style.cursor = code ? 'pointer' : '';
          setHover(code);
        });
        view.on('mouseout', () => setHover(undefined));
        view.on('click', (e) => {
          const touch = (e.originalEvent as PointerEvent).pointerType === 'touch';
          // A name is part of its airport, so it can be clicked as well.
          const code =
            pinned(e.point, touch ? 16 : 9) ??
            nearest(e.point, touch ? 22 : 9) ??
            view.queryRenderedFeatures(e.point, { layers: airportLayers })[0]?.properties.code;
          if (code) chooseRef.current?.(code);
        });
        view.once('load', () => setReady(true));
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true);
      });
    return () => {
      request.abort();
      map.current?.remove();
    };
  }, []);

  function fit(shown: Place[], closest: number, animate = true) {
    const view = map.current;
    if (!view || !shown.length) return;
    const bounds = new LngLatBounds();
    for (const p of shown) bounds.extend([p.lon, p.lat]);
    const { clientWidth: w } = container.current!;
    const side = w < 640 ? 46 : Math.min(150, w * 0.14);
    view.fitBounds(bounds, {
      padding: { top: panel.current!.offsetHeight + 56, bottom: 100, left: side, right: side },
      maxZoom: closest,
      duration: animate && !reducedMotion() ? 900 : 0,
    });
  }
  const showTrip = (animate = true) => {
    const { lines, legs, places } = shape.current;
    if (lines.length) return fit(lines.flatMap((l) => l.points), 4.4, animate);
    // Without a line, as with an area at one end, show the airports themselves.
    const ends = legs.flatMap((l) => [...placeCodes(l.origin), ...placeCodes(l.destination)]);
    fit(unsplit(ends.flatMap((code) => places?.get(code) ?? [])), 4.4, animate);
  };
  function showRegion(list: string[]) {
    fit(unsplit(list.flatMap((code) => places?.get(code) ?? [])), 6);
  }

  // Hide the dots and names under the pins. The map stays where it is while a route is drawn.
  useEffect(() => {
    const view = map.current;
    if (!ready || !view) return;
    for (const layer of airportLayers) view.setFilter(layer, rankFilter(layer, codes));
    view.getSource<GeoJSONSource>('pins')!.setData({
      type: 'FeatureCollection',
      features: codes.flatMap((code) => {
        const place = places!.get(code);
        if (!place) return [];
        return {
          type: 'Feature',
          properties: { text: shortName(code) + ' ' + code, left: isLeft(code) },
          geometry: { type: 'Point', coordinates: [place.lon, place.lat] },
        };
      }),
    });
    if (!overlay.current!.dataset.shown) showTrip(false);
    overlay.current!.dataset.shown = 'yes';
  }, [ready, tripKey]);

  // When each line was first shown. A line that stays does not play again.
  const shownAt = useRef(new Map<string, number>());

  // Draw the route over the map. The map calls this before it paints, so both move as one.
  useEffect(() => {
    const view = map.current;
    if (!ready || !view) return;
    const root = overlay.current!;
    const still = reducedMotion();
    let frame = 0;
    const lineKey = (index: number) => index + trip[index].origin + trip[index].destination;
    const times = shownAt.current;
    const keys = shape.current.lines.map((l) => lineKey(l.index));
    for (const key of [...times.keys()]) if (!keys.includes(key)) times.delete(key);
    const fresh = keys.filter((key) => !times.has(key));
    fresh.forEach((key, i) => times.set(key, performance.now() + i * 350));
    const turnFor = (lon: number) => Math.round((view.getCenter().lng - lon) / 360) * 360;
    const draw = () => {
      const { lines, hover, from, focus, legs, places, codes } = shape.current;
      const pinned = new Map<string, { x: number; y: number }>();
      let moving = false;
      for (const { index, points } of lines) {
        const group = root.querySelector<SVGGElement>(`[data-line="${index}"]`);
        if (!group) continue;
        const turn = turnFor(points[points.length >> 1].lon);
        const at = points.map((p) => view.project([p.lon + turn, p.lat]));
        const { origin, destination } = trip[index];
        if (!pinned.has(origin)) pinned.set(origin, at[0]);
        if (!pinned.has(destination)) pinned.set(destination, at.at(-1)!);
        const d = 'M' + at.map((p) => p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('L');
        const time = still ? 1 : (performance.now() - times.get(lineKey(index))!) / 900;
        if (time < 1) moving = true;
        const done = ease(time);
        for (const path of group.querySelectorAll<SVGPathElement>('.line, .halo')) {
          path.setAttribute('d', d);
          path.style.strokeDasharray = done < 1 ? `${done} 1` : 'none';
          path.style.opacity = done > 0.001 ? '1' : '0';
        }
        // The plane leads the line and comes to rest halfway.
        const spot = done * 0.5 * (at.length - 1);
        const i = Math.min(at.length - 2, Math.floor(spot));
        const [a, b] = [at[i], at[i + 1]];
        const x = a.x + (b.x - a.x) * (spot - i);
        const y = a.y + (b.y - a.y) * (spot - i);
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const length = Math.hypot(at.at(-1)!.x - at[0].x, at.at(-1)!.y - at[0].y);
        const marker = group.querySelector<SVGGElement>('.marker')!;
        marker.style.display = length > 60 ? '' : 'none';
        marker.setAttribute('transform', `translate(${x} ${y})`);
        marker.firstElementChild!.setAttribute(
          'transform',
          `rotate(${(angle * 180) / Math.PI + 90})`,
        );
        // Write the label on the outside of the curve.
        const chord = { x: (at[0].x + at.at(-1)!.x) / 2, y: (at[0].y + at.at(-1)!.y) / 2 };
        const mid = at[at.length >> 1];
        const out = Math.atan2(mid.y - chord.y, mid.x - chord.x);
        const label = marker.querySelector('text')!;
        label.setAttribute('x', String(Math.cos(out) * 30));
        label.setAttribute('y', String(Math.sin(out) * 22 + 5));
        label.style.opacity = String(Math.min(1, Math.max(0, time * 3 - 2)));
      }
      const pins: { pin: HTMLElement; x: number; y: number; left: boolean }[] = [];
      for (const code of codes) {
        const place = places?.get(code);
        const pin = root.querySelector<HTMLElement>(`[data-pin="${code}"]`);
        const ring = root.querySelector<SVGCircleElement>(`[data-ring="${code}"]`);
        if (!place || !pin || !ring) continue;
        const at = pinned.get(code) ?? view.project([place.lon + turnFor(place.lon), place.lat]);
        ring.setAttribute('cx', String(at.x));
        ring.setAttribute('cy', String(at.y));
        pins.push({ pin, x: at.x, y: at.y, left: pin.dataset.left === 'true' });
      }
      // Names on the same side that would cover each other are moved apart.
      pins.sort((a, b) => a.y - b.y);
      pins.forEach((p, i) => {
        for (const above of pins.slice(0, i))
          if (above.left === p.left && Math.abs(above.x - p.x) < 150)
            p.y = Math.max(p.y, above.y + 34);
      });
      const room = root.clientWidth;
      for (const { pin, x, y, left } of pins) {
        const size = pin.offsetWidth;
        const beside = left ? x - size - 13 : x + 13;
        const inside = Math.min(room - size - 6, Math.max(6, beside));
        // On a narrow screen a name would be cut off beside its dot, so it goes above.
        const above = inside !== beside && x > 0 && x < room;
        pin.style.transform =
          `translate(${above ? inside : beside}px, ${above ? y - 26 : y}px) translateY(-50%)`;
      }
      const tip = root.querySelector<HTMLElement>('.map-tip');
      const preview = root.querySelector<SVGPathElement>('.preview');
      const place = hover ? places?.get(hover) : undefined;
      if (place) {
        const at = view.project([place.lon + turnFor(place.lon), place.lat]);
        if (tip) tip.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, calc(-100% - 12px))`;
        // Show the leg that a click would add.
        const start = places?.get(from ?? '');
        const end =
          focus.kind === 'end' && focus.end === 'origin'
            ? places?.get(legs[focus.leg].destination)
            : undefined;
        if (preview) {
          const points = start ? routeLine(start, place, 0.13, true) : end && routeLine(place, end, 0.13, true);
          const turn = points && turnFor((start ? points.at(-1)! : points[0]).lon);
          const at = points?.map((p) => view.project([p.lon + turn!, p.lat]));
          preview.setAttribute('d', at ? 'M' + at.map((p) => p.x + ' ' + p.y).join('L') : '');
        }
      }
      if (moving) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(draw);
      }
    };
    drawRef.current = draw;
    draw();
    view.on('move', draw);
    view.on('resize', draw);
    return () => {
      cancelAnimationFrame(frame);
      view.off('move', draw);
      view.off('resize', draw);
    };
  }, [ready, tripKey]);
  useEffect(() => drawRef.current(), [hover, steps]);

  // A pin shows its own name.
  const hovered = hover && !codes.includes(hover) ? places?.get(hover) : undefined;
  return (
    <dialog
      ref={dialog}
      className="map-dialog"
      aria-labelledby="map-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <div ref={container} className={ready ? 'map-canvas ready' : 'map-canvas'} />
      <div ref={overlay} className="map-overlay" aria-hidden="true">
        <svg>
          {hover && <path className="preview" />}
          {lines.map(({ index }) => {
            const { origin, destination } = trip[index];
            const back = roundTrip && index === 1;
            const faded = focus.kind !== 'trip' && index !== focus.leg;
            return (
              <g
                key={index + origin + destination}
                data-line={index}
                className={(back ? 'back' : 'out') + (faded ? ' faded' : '')}
              >
                <path className="halo" pathLength={1} />
                <path className="line" pathLength={1} />
                <g className="marker">
                  <path className="plane" d={planeShape} />
                  <text>{roundTrip ? (back ? '回程' : '去程') : multi ? `第 ${index + 1} 段` : ''}</text>
                </g>
              </g>
            );
          })}
          {ready && codes.map((code) => <circle key={code} data-ring={code} r={5.5} />)}
        </svg>
        {ready &&
          codes.map((code) => (
            <div
              key={code}
              data-pin={code}
              data-left={isLeft(code)}
              className={
                focus.kind === 'trip' || code === ends.origin || code === ends.destination
                  ? 'map-pin'
                  : 'map-pin other'
              }
            >
              <span>
                {multi && !(draft.from && focus.kind === 'leg') && (
                  <i>{stops.flatMap((c, i) => (c === code ? [i + 1] : [])).join('、')}</i>
                )}
                <b>{shortName(code)}</b> {code}
              </span>
            </div>
          ))}
        {hovered && (
          <div className="map-tip">
            <span>
              <b>{getAirportNameZh(hovered.code)}</b> {hovered.code}{' '}
              <small>{hovered.countryZh}</small>
            </span>
          </div>
        )}
      </div>
      {!ready && (
        <p className="map-status" role="status">
          {failed ? '無法載入地圖，請關閉後重試' : '載入地圖中…'}
        </p>
      )}
      <div ref={panel} className="map-route">
        <h2 id="map-title">在地圖上安排航線</h2>
        {only === undefined && (
          <div className="trip-tabs" role="group" aria-label="行程類型">
            {(Object.keys(tripNames) as TripType[]).map((type) => (
              <button
                type="button"
                key={type}
                aria-pressed={type === tripType}
                onClick={() => step(changeType(draft, type))}
              >
                {tripNames[type]}
              </button>
            ))}
          </div>
        )}
        {multi && only === undefined && (
          <div className="map-legs" role="group" aria-label="點選方式">
            <button
              type="button"
              aria-pressed={focus.kind === 'trip'}
              onClick={() => step({ tripType, legs, focus: { kind: 'trip' } })}
            >
              整趟
            </button>
            {legs.map((_, i) => (
              <button
                type="button"
                key={i}
                aria-pressed={focus.kind !== 'trip' && focus.leg === i}
                onClick={() => step({ tripType, legs, focus: { kind: 'leg', leg: i } })}
              >
                第 {i + 1} 段
              </button>
            ))}
            {legs.length > 0 && legs.length < maxLegs && !draft.extending && (
              <button
                type="button"
                onClick={() => step({ tripType, legs, focus: { kind: 'trip' }, extending: true })}
              >
                <Plus size={15} />
                接下一段
              </button>
            )}
          </div>
        )}
        {multi && focus.kind === 'trip' ? (
          <ol className="map-stops" aria-label="依序停留的機場">
            {stops.map((code, i) => (
              <li key={i}>
                <strong>{shortName(code)}</strong> {code}
              </li>
            ))}
            {from && <li className="next">點地圖選下一站</li>}
            {!from && <li className="next">再點地圖會重新規劃</li>}
          </ol>
        ) : (
          <div className="map-ends" role="group" aria-label="要選擇的機場">
            {(['origin', 'destination'] as const).map((end) => {
              const code = ends[end];
              const active = end === choosing;
              return (
                <button
                  type="button"
                  key={end}
                  aria-pressed={active}
                  disabled={!ends.origin || !ends.destination}
                  onClick={() =>
                    step({ tripType, legs, focus: { kind: 'end', leg: 'leg' in focus ? focus.leg : 0, end } })
                  }
                >
                  <small>{(active ? '點地圖選' : '') + endNames[end]}</small>
                  <span>
                    {code ? (
                      <>
                        <strong>{placeName(code)}</strong>{' '}
                        {isArea(code) ? placeCodes(code).length + ' 座機場' : code}
                      </>
                    ) : (
                      '尚未選擇'
                    )}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              className="icon map-swap"
              aria-label="互換出發地與目的地"
              disabled={!ends.origin || !ends.destination || ends.origin === ends.destination}
              onClick={() => {
                const index = 'leg' in focus ? focus.leg : 0;
                const turned = legs.map((l, i) =>
                  i === index ? { origin: l.destination, destination: l.origin } : l,
                );
                step({ tripType, legs: turned, focus });
              }}
            >
              <ArrowLeftRight size={15} />
            </button>
          </div>
        )}
        {problem && !draft.from && <small role="alert">{problem}</small>}
      </div>
      <button type="button" className="icon map-close" aria-label="關閉地圖" onClick={onClose}>
        <X size={20} />
      </button>
      <div className="map-zoom">
        <button
          type="button"
          className="icon"
          aria-label="放大"
          onClick={() => map.current?.zoomIn({ duration: 350 })}
        >
          <Plus size={18} />
        </button>
        <button
          type="button"
          className="icon"
          aria-label="縮小"
          onClick={() => map.current?.zoomOut({ duration: 350 })}
        >
          <Minus size={18} />
        </button>
      </div>
      <div className="map-bar">
        <div className="region-tabs" role="group" aria-label="移到地區">
          <button type="button" onClick={() => showTrip()}>
            目前航線
          </button>
          <button
            type="button"
            onClick={() => map.current?.flyTo({ center: [150, 22], zoom: 1.3, duration: 900 })}
          >
            全世界
          </button>
          {regions
            .filter((r) => r.name !== '其他')
            .map((r) => (
              <button type="button" key={r.name} onClick={() => showRegion(r.codes)}>
                {r.name}
              </button>
            ))}
        </div>
        <div className="map-actions">
          <button
            type="button"
            className="map-undo"
            disabled={steps.length === 1}
            onClick={() => setSteps(steps.slice(0, -1))}
          >
            <Undo2 size={17} />
            復原
          </button>
          <button
            type="button"
            className="primary"
            disabled={!legs.length || !!draft.from || !!problem}
            onClick={() => {
              onApply(legs, tripType);
              onClose();
            }}
          >
            {multi && legs.length ? `完成（${legs.length} 段）` : '完成'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
