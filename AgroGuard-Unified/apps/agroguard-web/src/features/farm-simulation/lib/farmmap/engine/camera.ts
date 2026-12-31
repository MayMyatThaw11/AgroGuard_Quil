import type { GeoJSONSource } from 'maplibre-gl';
import { fieldsOf } from '../farmMapGeometry.ts';
import { lightFor } from '../sun.ts';
import type { Farm } from '../farmMapTypes.ts';
import { clearSource } from './dataAssembly.ts';
import type { EngineContext, FlyTarget } from './engineTypes.ts';
import { applyRelief } from './viewModes.ts';

const PADDING = { left: 300, right: 380, top: 60, bottom: 90 };
export const PHONE_SHEET = 0.54;

export const isPhone = () => window.matchMedia('(max-width: 639px)').matches;

export const viewPadding = (height: number) => (isPhone() ? { left: 0, right: 0, top: 0, bottom: Math.round(height * PHONE_SHEET) } : { ...PADDING });

export function fly(ctx: EngineContext, target: FlyTarget, flat = false) {
  const cinematic = ctx.state.cinematic && !flat;
  const pitch = cinematic ? (target.zoom >= 12 ? 55 : target.zoom >= 9 ? 35 : 0) : 0;
  const bearing = cinematic && target.zoom >= 9 ? (target.bearing ?? -14) : 0;
  ctx.map.flyTo({ curve: 1.55, speed: 0.85, essential: true, pitch, bearing, padding: viewPadding(ctx.map.getContainer().clientHeight), center: target.center, zoom: target.zoom, duration: target.duration });
}

export function focusFarm(ctx: EngineContext, farm: Farm) {
  const zoom = Math.max(13, Math.min(16.2, 16.4 - Math.log2(Math.sqrt(farm.area * 10000) / 40) * 0.9));
  fly(ctx, { center: [farm.lon, farm.lat], zoom, bearing: ctx.state.cinematic ? farm.bearing * 0.6 - 12 : 0, duration: 3000 });
}

export function select(ctx: EngineContext, farmId: string | null) {
  const farm = farmId ? ctx.data.farmById[farmId] : null;
  const source = ctx.map.getSource('aq-sel') as GeoJSONSource | undefined;
  if (!source) return;
  if (!farm) {
    clearSource(ctx, 'aq-sel');
    return;
  }
  source.setData({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [fieldsOf(farm).bound] } }],
  });
}

const OPENING: Record<'myanmar' | 'asean', Record<'phone' | 'wide', { center: [number, number]; zoom: number }>> = {
  myanmar: { phone: { center: [96.6, 25], zoom: 3.95 }, wide: { center: [96, 19.3], zoom: 4.65 } },
  asean: { phone: { center: [104, 22.5], zoom: 3.1 }, wide: { center: [109.5, 7.8], zoom: 3.8 } },
};

export function establishing(ctx: EngineContext, area: 'myanmar' | 'asean' = 'myanmar') {
  const view = OPENING[area][isPhone() ? 'phone' : 'wide'];
  ctx.map.jumpTo({ ...view, pitch: 0, bearing: 0 });
}

export function setTerrain(ctx: EngineContext, on: boolean) {
  ctx.state.terrain = on;
  if (!ctx.state.ready) return;
  ctx.map.setTerrain(on ? { source: 'dem3d', exaggeration: 1.35 } : null);
  const centre = ctx.map.getCenter();
  ctx.map.setLight(on ? lightFor(centre.lat, centre.lng, new Date()) : { anchor: 'viewport', position: [1.15, 210, 30], intensity: 0.5, color: '#ffffff' });
  applyRelief(ctx);
  if (on && ctx.map.getPitch() < 30) ctx.map.easeTo({ pitch: 50, duration: 800 });
}
