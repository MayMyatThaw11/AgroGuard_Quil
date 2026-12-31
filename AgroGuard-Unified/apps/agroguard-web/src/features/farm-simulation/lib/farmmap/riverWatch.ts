import type { FeatureCollection } from 'geojson';
import type { FloodLevel } from '../api.ts';
import type { DivisionId, TownProps } from './mmFarmland.ts';
import rivers from './mm-rivers.json' with { type: 'json' };

export type { FloodLevel };

export interface RiverStation {
  id: string;
  name: string;
  my: string;
  river: string;
  lat: number;
  lon: number;
  danger_cm: number;
  gauge_2015_cm: number;
  level: FloodLevel;
  chance: number | null;
  first_date: string | null;
  now_pct: number | null;
}

export interface RiverMark {
  name: string;
  my: string;
  at: [number, number];
  division: string;
  level: FloodLevel;
}

export const riverLines = rivers as FeatureCollection;

export const RIVER_NAMES: Record<string, string> = { Ayeyarwady: 'ဧရာဝတီမြစ်', Chindwin: 'ချင်းတွင်းမြစ်', Sittaung: 'စစ်တောင်းမြစ်', Thanlwin: 'သံလွင်မြစ်', Bago: 'ပဲခူးမြစ်' };
// Beside the river, clear of the gauge towns on it.
export const RIVER_LABEL_AT: Record<string, [number, number]> = { Ayeyarwady: [96.05, 19.75], Chindwin: [96.0, 25.35], Sittaung: [97.05, 18.45], Thanlwin: [98.35, 20.6] };

export const STATION_DIVISION: Record<string, DivisionId> = {
  myitkyina: 'Kachin', bhamo: 'Kachin', katha: 'Sagaing', mandalay: 'Mandalay', nyaung_oo: 'Mandalay', magway: 'Magway', pyay: 'Bago', hinthada: 'Ayeyarwady',
  hkamti: 'Sagaing', homalin: 'Sagaing', mawlaik: 'Sagaing', kalewa: 'Sagaing', monywa: 'Sagaing', toungoo: 'Bago', madauk: 'Bago', hpa_an: 'Kayin', bago: 'Bago',
};

export const FLOOD_COLORS: Record<FloodLevel, string> = { unknown: '#7d8a86', low: '#2f8f5b', watch: '#d9930f', high: '#c2321f' };
export const LOW_STEPS = [5, 20, 40, 60] as const;
export const LOW_COLORS = ['#eef0e6', '#cfe3ea', '#9cc7dc', '#5b9cc4', '#2a6699'] as const;

const NEAR_DANGER_CM = 100;

export function stationView(s: RiverStation, replay: boolean): { level: FloodLevel; fill: number | null; overCm: number } {
  const overCm = s.gauge_2015_cm - s.danger_cm;
  if (!replay) return { level: s.level, fill: s.now_pct, overCm };
  return { level: overCm > 0 ? 'high' : overCm >= -NEAR_DANGER_CM ? 'watch' : 'low', fill: Math.round((s.gauge_2015_cm / s.danger_cm) * 100), overCm };
}

export function watchSummary(rows: readonly RiverStation[], replay: boolean): Record<FloodLevel, number> {
  const counts = { high: 0, watch: 0, low: 0, unknown: 0 };
  rows.forEach((s) => {
    counts[stationView(s, replay).level] += 1;
  });
  return counts;
}

export const lowestTowns = (rows: readonly TownProps[], division: string | null) =>
  rows.filter((r) => r.low >= LOW_STEPS[0] && (!division || r.division === division)).sort((a, b) => b.low - a.low || a.height - b.height).slice(0, 5);

export const marksOf = (rows: readonly RiverStation[], replay: boolean): RiverMark[] =>
  rows.map((s) => ({ name: s.name, my: s.my, at: [s.lon, s.lat], division: STATION_DIVISION[s.id], level: stationView(s, replay).level }));
