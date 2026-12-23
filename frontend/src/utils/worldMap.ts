export interface Place {
  lon: number;
  lat: number;
}
export interface MapLeg {
  origin: string;
  destination: string;
}

const radians = Math.PI / 180;
/** Web Mercator, in degrees on both axes, so that a line keeps its shape on the map. */
const toY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * radians) / 2)) / radians;
const toLat = (y: number) => (2 * Math.atan(Math.exp(y * radians)) - Math.PI / 2) / radians;

/**
 * The great circle between two places, bowed slightly to one side. A long route is curved already,
 * so it is bowed less. A single route bows the way it curves. Longitude runs on past 180°
 * instead of jumping, so a flight over the Pacific stays in one piece.
 */
export function routeLine(from: Place, to: Place, bow: number, single = false, steps = 64): Place[] {
  const vector = ({ lon, lat }: Place) => {
    const [a, b] = [lon * radians, lat * radians];
    return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
  };
  const [p, q] = [vector(from), vector(to)];
  const angle = Math.acos(Math.min(1, Math.max(-1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  let previous = from.lon;
  const line = Array.from({ length: steps + 1 }, (_, i) => {
    if (i === 0 || angle < 1e-6) return { x: from.lon, y: toY(from.lat) };
    const t = i / steps;
    const [a, b] = [Math.sin((1 - t) * angle), Math.sin(t * angle)];
    const [x, y, z] = p.map((v, axis) => a * v + b * q[axis]);
    let lon = Math.atan2(y, x) / radians;
    lon += Math.round((previous - lon) / 360) * 360;
    previous = lon;
    return { x: lon, y: toY(Math.atan2(z, Math.hypot(x, y)) / radians) };
  });
  const [dx, dy] = [line[steps].x - line[0].x, line[steps].y - line[0].y];
  // The side does not depend on the direction of travel, so a return never covers the way out.
  const half = line[steps >> 1];
  const curve =
    (dx * (half.y - line[0].y) - dy * (half.x - line[0].x)) / (dx * dx + dy * dy || 1);
  const up = dx > 0 || (dx === 0 && dy > 0) ? 1 : -1;
  const way = single && Math.abs(curve) > 0.02 ? Math.sign(curve) : up;
  const side = (way * bow) / (1 + 10 * Math.abs(curve));
  return line.map(({ x, y }, i) => {
    const shift = Math.sin((i / steps) * Math.PI) * side;
    return { lon: x - dy * shift, lat: toLat(y + dx * shift) };
  });
}

/** One line per leg. Legs that join the same two airports are drawn side by side. */
export function tripLines(legs: MapLeg[], find: (code: string) => Place | undefined) {
  const pair = (leg: MapLeg) => [leg.origin, leg.destination].sort().join();
  return legs.flatMap((leg, index) => {
    const [from, to] = [find(leg.origin), find(leg.destination)];
    if (!from || !to || leg.origin === leg.destination) return [];
    const same = legs.map(pair);
    const shared = same.filter((s) => s === pair(leg)).length > 1;
    const earlier = same.slice(0, index).filter((s) => s === pair(leg)).length;
    // 1, -1, 2, -2: each further leg bows more, so that none covers another.
    const side = (1 + (earlier >> 1)) * (earlier % 2 ? -1 : 1);
    return [{ index, points: shared ? routeLine(from, to, side * 0.09) : routeLine(from, to, 0.13, true) }];
  });
}
