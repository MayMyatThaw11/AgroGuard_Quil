import regions from './farmmap/mm-admin1.json' with { type: 'json' };
import { getFarmMap } from './farmmap/farmMapData.ts';
import { regionAt } from './farmmap/harvestWatch.ts';
import type { FarmTarget } from './farmview/farmTarget.ts';

export type ScenarioContext = {
  mode: 'authorized' | 'example';
  farm_id: string;
  parcel_id: string;
  crop_id: string;
  region_id: string | null;
  contract_hash: string | null;
  scenario_id: string;
};

export type Bookmark = Pick<FarmTarget, 'kind' | 'id' | 'contract'> & { field: string };

export function resolveField(mark: Bookmark, target: FarmTarget): ScenarioContext | null {
  const field = target.fields.find((f) => f.id === mark.field);
  if (
    !field ||
    target.fields.filter((f) => f.id === mark.field).length !== 1 ||
    target.kind !== mark.kind ||
    target.id !== mark.id ||
    target.contract !== mark.contract ||
    (mark.kind === 'own' && !mark.contract)
  )
    return null;
  const region = mark.kind === 'example' ? exampleRegion(mark.id) : null;
  return {
    mode: mark.kind === 'example' ? 'example' : 'authorized',
    farm_id: mark.id,
    parcel_id: mark.field,
    contract_hash: mark.contract ?? null,
    region_id: region,
    crop_id:
      field.crop === 'rice' || field.crop === 'rice_lowland' ? 'paddy' : field.crop || 'unknown',
    scenario_id: crypto.randomUUID(),
  };
}

export function exampleRegion(id: string) {
  const map = getFarmMap();
  const farm = map.farmById[id];
  if (farm?.country !== 'Myanmar') return null;
  const town = map.anchorById[farm.anchor];
  const area = regionAt(regions, farm.lat, farm.lon);
  return town && area && area === regionAt(regions, town.lat, town.lon) ? area : null;
}
