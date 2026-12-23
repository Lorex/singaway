import type {
  ExpressionSpecification,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import countries from '../data/worldMap.json';

const topology = countries as unknown as Topology;
const shapes = topology.objects.countries;

/**
 * Let longitude run on past 180°, or a shape that crosses the date line would be drawn the long way
 * round. The map repeats such shapes on both sides by itself.
 */
function unwrap(line: number[][]) {
  let last = line[0][0];
  return line.map(([lon, lat]) => {
    last = lon + Math.round((last - lon) / 360) * 360;
    return [last, lat];
  });
}
const land: GeoJSON.Feature = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'MultiPolygon',
    coordinates: feature(topology, shapes as GeometryCollection).features.flatMap(
      ({ geometry: g }) =>
        g.type === 'Polygon'
          ? [g.coordinates.map(unwrap)]
          : g.type === 'MultiPolygon'
            ? g.coordinates.map((polygon) => polygon.map(unwrap))
            : [],
    ),
  },
};
/** Lines shared by two countries are borders. The rest are coast. */
const edges = (shared: boolean): GeoJSON.MultiLineString => ({
  type: 'MultiLineString',
  coordinates: mesh(
    topology,
    shapes as GeometryCollection,
    (a, b) => (a !== b) === shared,
  ).coordinates.map(unwrap),
});

/**
 * Smaller airports appear while zooming in: first the dot, then its name. The map takes the weight
 * of the text from the name of the first font.
 */
const tiers = [
  { rank: 5, zoom: 0, name: 0, size: 14, dot: 4.5, color: '#006f64', text: '#14393a', font: 'Arial Bold' },
  { rank: 4, zoom: 2.6, name: 3.4, size: 13, dot: 3.2, color: '#4b918a', text: '#3b5a5b', font: 'Arial Medium' },
  { rank: 3, zoom: 4, name: 4.8, size: 12, dot: 2.6, color: '#7aaaa5', text: '#53706f', font: 'Arial Medium' },
  { rank: 2, zoom: 4.8, name: 5.6, size: 12, dot: 2.3, color: '#8fb6b2', text: '#53706f', font: 'Arial Medium' },
  { rank: 1, zoom: 5.6, name: 6.4, size: 12, dot: 2.1, color: '#9dbfbc', text: '#53706f', font: 'Arial Medium' },
];
const fadeIn = (zoom: number): ExpressionSpecification | number =>
  zoom ? ['interpolate', ['linear'], ['zoom'], zoom, 0, zoom + 0.5, 1] : 1;

export const dotLayers = tiers.map((t) => 'dot-' + t.rank);
export const airportLayers = [...dotLayers, ...tiers.map((t) => 'name-' + t.rank)];
export const rankFilter = (layer: string, hidden: string[]): ExpressionSpecification => [
  'all',
  ['==', ['get', 'rank'], Number(layer.split('-')[1])],
  ['!', ['in', ['get', 'code'], ['literal', hidden]]],
];

export function mapStyle(airports: GeoJSON.FeatureCollection): StyleSpecification {
  const airportStyle: LayerSpecification[] = [
    ...tiers.slice().reverse().map(
      (t): LayerSpecification => ({
        id: 'dot-' + t.rank,
        type: 'circle',
        source: 'airports',
        minzoom: t.zoom,
        filter: rankFilter('dot-' + t.rank, []),
        paint: {
          'circle-radius': [
            'interpolate', ['linear'], ['zoom'], 1, t.dot * 0.75, 6, t.dot * 1.25,
          ],
          'circle-color': t.color,
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 1.2,
          'circle-opacity': fadeIn(t.zoom),
          'circle-stroke-opacity': fadeIn(t.zoom),
        },
      }),
    ),
    // Layers further down are placed first, so the main airports keep their names.
    ...tiers.slice().reverse().map(
      (t): LayerSpecification => ({
        id: 'name-' + t.rank,
        type: 'symbol',
        source: 'airports',
        minzoom: t.name,
        filter: rankFilter('name-' + t.rank, []),
        layout: {
          'text-field': ['get', 'name'],
          'text-font': [t.font, 'Arial', 'PingFang TC', 'Microsoft JhengHei'],
          'text-size': t.size,
          'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
          'text-radial-offset': 0.6,
          'text-justify': 'auto',
          'text-max-width': 20,
          'text-padding': t.rank === 5 ? 3 : 7,
          'symbol-sort-key': ['get', 'order'],
        },
        paint: {
          'text-color': t.text,
          'text-halo-color': '#fffdf6',
          'text-halo-width': 1.6,
        },
      }),
    ),
  ];
  return {
    version: 8,
    sources: {
      land: { type: 'geojson', data: land, tolerance: 0.2 },
      coast: { type: 'geojson', data: edges(false), tolerance: 0.2 },
      borders: { type: 'geojson', data: edges(true), tolerance: 0.2 },
      airports: { type: 'geojson', data: airports },
      pins: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'sea', type: 'background', paint: { 'background-color': '#d3e8e8' } },
      // Shallow water, as in the illustration on the home page.
      {
        id: 'shallows',
        type: 'line',
        source: 'coast',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#e9f4f1',
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 5, 6, 22],
          'line-blur': ['interpolate', ['linear'], ['zoom'], 1, 3, 6, 12],
        },
      },
      {
        id: 'land',
        type: 'fill',
        source: 'land',
        paint: { 'fill-color': '#fbf8ee', 'fill-antialias': false },
      },
      {
        id: 'coast',
        type: 'line',
        source: 'coast',
        paint: { 'line-color': '#b5d0cc', 'line-width': 0.8 },
      },
      {
        id: 'borders',
        type: 'line',
        source: 'borders',
        paint: { 'line-color': '#dcd8c8', 'line-width': 0.9 },
      },
      ...airportStyle,
      // Invisible text under the pins, which keeps other names away from them.
      {
        id: 'pin-space',
        type: 'symbol',
        source: 'pins',
        layout: {
          'text-field': ['get', 'text'],
          'text-font': ['Arial Bold', 'Arial', 'PingFang TC', 'Microsoft JhengHei'],
          'text-size': 15,
          'text-anchor': ['case', ['get', 'left'], 'right', 'left'],
          'text-offset': ['case', ['get', 'left'], ['literal', [-1.2, 0]], ['literal', [1.2, 0]]],
          'text-max-width': 40,
          'text-padding': 8,
          'text-allow-overlap': true,
        },
        paint: { 'text-opacity': 0 },
      },
    ],
  };
}
