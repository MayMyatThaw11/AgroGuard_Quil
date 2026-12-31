import type { FeatureCollection } from 'geojson';
import { MYANMAR_DIVISIONS } from '../myanmarLocations.ts';
import crops from './mm-division-crops.json' with { type: 'json' };
import lowland from './mm-lowland.json' with { type: 'json' };
import divisions from './mm-divisions.json' with { type: 'json' };

export interface TownProps {
  id: string;
  name: string;
  my: string | null;
  division: string;
  cropHa: number | null;
  share: number | null;
  /** Percent of the land within 5 m of sea level. */
  low: number;
  /** Median height in metres above sea level. */
  height: number;
}

export type DivisionId = keyof typeof crops.divisions;

const place = new Map(divisions.features.map((f) => [f.properties.division, f.properties]));

export const DIVISIONS = MYANMAR_DIVISIONS.map((d) => {
  const id = (d.id[0].toUpperCase() + d.id.slice(1)) as DivisionId;
  return { id, kind: d.kind, name: d.name, my: d.my, shortMy: d.my.replace(/(တိုင်းဒေသကြီး|ပြည်ထောင်စုနယ်မြေ|ပြည်နယ်)$/, '').trim(), at: place.get(id)?.at as [number, number], box: place.get(id)?.box as [number, number, number, number] };
});

export const isDivision = (id: string): id is DivisionId => id in crops.divisions;
export const divisionShapes = divisions as FeatureCollection;
export const cropsOf = (id: DivisionId) => crops.divisions[id];
export const CROP_YEAR = crops.year.replace(/-20/, '–');

const heights = lowland.towns as Record<string, number[]>;

export const withHeights = (raw: FeatureCollection): FeatureCollection => ({
  ...raw,
  features: raw.features.map((f) => {
    const [low, height] = heights[f.properties?.id];
    return { ...f, properties: { ...f.properties, low, height } };
  }),
});

let towns: Promise<FeatureCollection> | null = null;
export function loadTowns(): Promise<FeatureCollection> {
  towns ??= import('./mm-townships.json').then((m) => withHeights(m.default as FeatureCollection)).catch((error: unknown) => {
    towns = null;
    throw error;
  });
  return towns;
}

export const SHARE_STEPS = [5, 20, 40, 60] as const;
export const SHARE_COLORS = ['#f4ecc6', '#dbe19b', '#aac971', '#6fa34d', '#3b7a3c'] as const;

export function divisionFacts(rows: readonly TownProps[], id: string) {
  const own = rows.filter((r) => r.division === id).sort((a, b) => (b.cropHa ?? 0) - (a.cropHa ?? 0));
  const cropHa = own.reduce((sum, r) => sum + (r.cropHa ?? 0), 0);
  const landHa = own.reduce((sum, r) => sum + (r.share ? ((r.cropHa ?? 0) * 100) / r.share : 0), 0);
  return { count: own.length, cropHa, share: landHa ? Math.round((cropHa / landHa) * 100) : 0, top: own.slice(0, 5) };
}

// Satellite area is an estimate, so it is rounded to the nearest thousand acres.
export const toAcres = (hectares: number) => Math.round((hectares * 2.47105) / 1000) * 1000;

// Myanmar counts large areas in lakh (100,000), so the Burmese text does too.
export function acresText(acres: number, my: boolean): string {
  if (my) return acres >= 100_000 ? `${(acres / 100_000).toFixed(1)} သိန်း ဧက` : `${Math.round(acres).toLocaleString('en')} ဧက`;
  return acres >= 1_000_000 ? `${(acres / 1_000_000).toFixed(2)} million acres` : `${Math.round(acres).toLocaleString('en')} acres`;
}

export const CROP_NAMES: Record<string, { en: string; my: string }> = {
  paddy: { en: 'Rice (paddy)', my: 'စပါး' },
  sesame: { en: 'Sesame', my: 'နှမ်း' },
  groundnut: { en: 'Groundnut', my: 'မြေပဲ' },
  black_gram: { en: 'Black gram', my: 'မတ်ပဲ' },
  green_gram: { en: 'Green gram', my: 'ပဲတီစိမ်း' },
  pigeon_pea: { en: 'Pigeon pea', my: 'ပဲစဉ်းငုံ' },
  chickpea: { en: 'Chickpea', my: 'ကုလားပဲ' },
  cowpea: { en: 'Cowpea', my: 'ပဲလွန်း' },
  soybean: { en: 'Soybean', my: 'ပဲပုပ်' },
  rice_bean: { en: 'Rice bean', my: 'ပဲယဉ်း' },
  other_pulses: { en: 'Other pulses', my: 'အခြားပဲမျိုးစုံ' },
  maize: { en: 'Maize', my: 'ပြောင်း' },
  sunflower: { en: 'Sunflower', my: 'နေကြာ' },
  sugarcane: { en: 'Sugarcane', my: 'ကြံ' },
  cassava: { en: 'Cassava', my: 'ပီလောပီနံ' },
  chillies: { en: 'Chillies', my: 'ငရုတ်' },
  betel_nut: { en: 'Betel nut', my: 'ကွမ်းသီး' },
  betel_leaves: { en: 'Betel leaves', my: 'ကွမ်းရွက်' },
};
