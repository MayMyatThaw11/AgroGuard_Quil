import type { FarmMap } from './farmMapData.ts';
import { nearestPoi } from './farmMapSearch.ts';
import { haversineKm } from './farmMapRandom.ts';
import { distanceLabel } from './farmMapWeather.ts';
import { isRecorded, placeName } from './mmPlaces.ts';
import type { Farm, Poi } from './farmMapTypes.ts';
import type { RouteStop } from './engine/engineTypes.ts';

export const BASE_STOP = 'base';
const STOP_TYPES: readonly Poi['type'][] = ['market', 'storage', 'mill', 'water'];
const NEAREST_RECORDED = 6;

export function routeOptions(map: FarmMap, anchorId: string, farm: Farm | null, target: Poi | null = null): RouteStop[] {
  const anchor = map.anchorById[anchorId];
  const options: RouteStop[] = [{ id: BASE_STOP, label: `Field office · ${anchor.town} (my location)`, lat: anchor.lat - 0.002, lon: anchor.lon + 0.002 }];
  if (farm) options.push({ id: farm.id, label: `${farm.id} · ${farm.name}`, lat: farm.lat, lon: farm.lon });
  const near = farm ?? target ?? anchor;
  const recorded = (['market', 'water'] as const).flatMap((type) => map.pois
    .filter((p) => p.type === type && isRecorded(p) && p.country === anchor.country)
    .sort((a, b) => haversineKm(near, a) - haversineKm(near, b))
    .slice(0, NEAREST_RECORDED));
  const stops = [...recorded, ...map.pois.filter((p) => p.anchor === anchorId && STOP_TYPES.includes(p.type) && !isRecorded(p))];
  stops.forEach((p) => options.push({ id: p.id, label: isRecorded(p) && p !== near ? `${placeName(p)} · ${distanceLabel(haversineKm(near, p))}` : placeName(p), lat: p.lat, lon: p.lon }));
  anchor.farms
    .filter((f) => !farm || f.id !== farm.id)
    .slice(0, 12)
    .forEach((f) => options.push({ id: f.id, label: `${f.id} · ${f.name}`, lat: f.lat, lon: f.lon }));
  return options;
}

export interface RouteDraft {
  options: RouteStop[];
  from: string;
  to: string;
}

export function draftForFarm(map: FarmMap, farm: Farm): RouteDraft {
  const market = nearestPoi(map, farm, 'market');
  return { options: routeOptions(map, farm.anchor, farm), from: farm.id, to: market ? market.poi.id : BASE_STOP };
}

export function draftForPoi(map: FarmMap, poi: Poi): RouteDraft {
  const farm = 'farm' in poi ? map.farmById[poi.farm] : null;
  return { options: routeOptions(map, poi.anchor, farm, poi), from: farm ? farm.id : BASE_STOP, to: poi.id };
}
