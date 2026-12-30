import type { GoogleEarthLandParcel } from '../../types.ts';
import { isSimpleRing, ringAreaHa, tracedRing, type Corner } from '../../lib/farmmap/trace.ts';
import { buildCustomGoogleEarthParcel } from '../../lib/googleEarth.ts';
import { boundaryLabel } from './boundaryLabel.ts';

export type ParcelImport = { parcel: GoogleEarthLandParcel } | { error: string };

const onGlobe = (lat: number, lon: number) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

const degrees = (text: string) => (text.trim() === '' ? NaN : Number(text));

function stableId(corners: readonly Corner[]): string {
  let hash = 0;
  for (const char of JSON.stringify(corners)) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return `file_outline_${hash.toString(36)}`;
}

export function fileParcel(text: string): ParcelImport {
  let doc: { geometry?: { type?: unknown; coordinates?: unknown }; properties?: { name?: unknown } } | null;
  try {
    doc = JSON.parse(text);
  } catch {
    return { error: 'This is not valid GeoJSON. Check the text and try again.' };
  }
  const rings = doc?.geometry?.coordinates;
  const ring: unknown = Array.isArray(rings) ? rings[0] : null;
  if (doc?.geometry?.type !== 'Polygon' || !Array.isArray(ring)) return { error: 'Expected one GeoJSON Feature with a Polygon.' };
  const corners: Corner[] = [];
  for (const point of ring as unknown[]) {
    const lon: unknown = Array.isArray(point) ? point[0] : null;
    const lat: unknown = Array.isArray(point) ? point[1] : null;
    if (typeof lat !== 'number' || typeof lon !== 'number' || !onGlobe(lat, lon)) {
      return { error: 'Every corner must be a valid [longitude, latitude] pair.' };
    }
    corners.push([lat, lon]);
  }
  const closed = tracedRing(corners);
  const area = ringAreaHa(closed);
  if (closed.length < 4 || !(area > 0)) return { error: 'The outline needs at least 3 corners that enclose an area.' };
  if (!isSimpleRing(closed)) return { error: 'The outline crosses itself. Correct the corners and try again.' };
  const open = closed.slice(0, -1);
  const lat = open.reduce((sum, p) => sum + p[0], 0) / open.length;
  const lon = open.reduce((sum, p) => sum + p[1], 0) / open.length;
  const name = typeof doc.properties?.name === 'string' && doc.properties.name.trim() ? doc.properties.name.trim() : 'Imported outline';
  return {
    parcel: {
      ...buildCustomGoogleEarthParcel(name, lat, lon, area, 'lowland-delta'),
      id: stableId(closed),
      region: boundaryLabel('file', false),
      source: 'custom-geojson',
      polygonCoords: closed.map(([y, x]) => [x, y]),
    },
  };
}

export function generatedParcel(name: string, latText: string, lonText: string, areaText: string, zone: GoogleEarthLandParcel['primaryEcoZone']): ParcelImport {
  const lat = degrees(latText);
  const lon = degrees(lonText);
  const area = degrees(areaText);
  if (!onGlobe(lat, lon)) return { error: 'Enter a latitude from -90 to 90 and a longitude from -180 to 180.' };
  if (!Number.isFinite(area) || area <= 0) return { error: 'Enter an area above 0 hectares.' };
  return { parcel: { ...buildCustomGoogleEarthParcel(name, lat, lon, area, zone), region: boundaryLabel('generated', false) } };
}
