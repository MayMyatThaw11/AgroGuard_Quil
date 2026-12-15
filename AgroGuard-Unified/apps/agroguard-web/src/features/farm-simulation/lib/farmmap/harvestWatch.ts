import { inside, type XZ } from '../fieldsim/localFrame.ts';
import type { LotList } from '../api.ts';

export type Division = { name: string; lat: number; lon: number; polys: number[][][][] };

export function regionAt(regions: Division[], lat: number, lon: number) {
  return regions.find(r => r.polys.some(([outer, ...holes]) =>
    inside([lon, lat], outer as XZ[]) && !holes.some(hole => inside([lon, lat], hole as XZ[]))
  ))?.name;
}

export function lotSummary(list: LotList, farm: string, now: number) {
  if (list.farm_id !== farm || list.offset !== 0 || list.total !== list.lots.length) return null;
  const day = 86400000;
  const today = Math.floor((now + 6.5 * 3600000) / day);
  let flags = 0, checked = 0, unknown = 0;
  const issues: string[] = [];
  for (const lot of list.lots) {
    if (lot.farm_id !== farm) return null;
    const age = today - Date.parse(lot.harvested_on + 'T00:00:00Z') / day;
    if (lot.voided_at || !Number.isFinite(age) || age < 0 || age >= 30) continue;
    if (lot.flags.length) {
      flags++;
      issues.push(lot.id + ' · ' + lot.flags.join(' · '));
    } else if (Number.isFinite(lot.moisture_now) || lot.mill) checked++;
    else unknown++;
  }
  return { flags, checked, unknown, issues };
}

type Grid = {
  latitude: number; longitude: number;
  hourly_units?: { time: string; precipitation: string };
  hourly?: { time: number[]; precipitation: number[] };
};

export function rainWindow(grid: Grid | undefined, area: Division, now: number) {
  if (!grid?.hourly || grid.hourly_units?.precipitation !== 'mm' || grid.hourly_units.time !== 'unixtime') return null;
  if (!(Math.abs(grid.latitude - area.lat) < 0.3 && Math.abs(grid.longitude - area.lon) < 0.3)) return null;
  const { time, precipitation } = grid.hourly;
  const start = Math.floor(now / 3600000) * 3600;
  if (!Array.isArray(time) || !Array.isArray(precipitation) || time.length !== precipitation.length) return null;
  const i = time.indexOf(start + 3600);
  if (i < 0 || i + 24 > time.length) return null;
  let mm = 0;
  for (let j = 0; j < 24; ++j) {
    const value = precipitation[i+j];
    if (time[i+j] !== start + (j+1)*3600 || !Number.isFinite(value) || value < 0) return null;
    mm += value;
  }
  return +mm.toFixed(1);
}

export async function rainForecast(regions: Division[], signal: AbortSignal) {
  const query = new URLSearchParams({
    latitude: regions.map(r => r.lat).join(','), longitude: regions.map(r => r.lon).join(','),
    hourly:'precipitation', forecast_hours:'26', timeformat:'unixtime', timezone:'GMT'
  });
  const response = await fetch('https://api.open-meteo.com/v1/forecast?' + query, {signal});
  if (!response.ok) throw new Error('Forecast unavailable');
  const grids: Grid[] = await response.json();
  if (!Array.isArray(grids) || grids.length !== regions.length) throw new Error('Incomplete forecast');
  return grids;
}
