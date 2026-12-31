import { mainField, type FarmTarget } from './farmview/farmTarget.ts';
import type { Bookmark } from './scenario.ts';

export interface FarmPlace {
  kind: 'own' | 'example' | null;
  farmId: string;
  label: string | null;
  parcelId: string | null;
  contract: string | null;
}

export type FarmBookmark = Bookmark & { open: boolean };

interface PlaceInput {
  view: string;
  opened: string;
  onMap: FarmPlace | null;
  inCase: FarmPlace | null;
}

type ExportTarget = Pick<FarmTarget, 'kind' | 'id' | 'contract'> & {
  fields: readonly Pick<FarmTarget['fields'][number], 'id' | 'ring'>[];
};

export function farmPlace({ view, opened, onMap, inCase }: PlaceInput): FarmPlace {
  const bare: FarmPlace = { kind: null, farmId: opened, label: null, parcelId: null, contract: null };
  if (view === 'ops') return bare;
  return (view === 'farm-map' ? onMap : inCase) ?? bare;
}

export function markFarm(target: FarmTarget | null, open: boolean): FarmBookmark | null {
  return target && { kind: target.kind, id: target.id, contract: target.contract, field: mainField(target)?.id ?? '', open };
}

export function askedPlace(asked: Bookmark | null): FarmPlace | null {
  return asked && { kind: asked.kind, farmId: asked.id, label: null, parcelId: null, contract: null };
}

export function fieldFeature(place: FarmPlace, target: ExportTarget | null | undefined) {
  if (!target || target.kind !== place.kind || target.id !== place.farmId || (target.contract ?? null) !== place.contract) return null;
  const field = target.fields.find((item) => item.id === place.parcelId);
  if (!field || field.ring.length < 3) return null;
  const ring = field.ring.map(([lat, lon]) => [lon, lat]);
  const [first, last] = [ring[0], ring[ring.length - 1]];
  if (first[0] !== last[0] || first[1] !== last[1]) ring.push([...first]);
  return {
    type: 'Feature' as const,
    properties: { farm_id: place.farmId, parcel_id: place.parcelId, contract_hash: place.contract, source: place.kind },
    geometry: { type: 'Polygon' as const, coordinates: [ring] },
  };
}
