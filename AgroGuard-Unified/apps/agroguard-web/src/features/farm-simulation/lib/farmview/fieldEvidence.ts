import { readingState, type Reading } from './fieldLab.ts';

const units: Record<string, string> = {
  water_depth_cm: 'cm',
  wind_ms: 'm/s',
  temperature_c: 'C',
  humidity_pct: '%',
  rain_mm: 'mm',
  battery_v: 'V',
  dissolved_oxygen_mg_l: 'mg/L',
  water_temp_c: 'C',
  head_count: 'head',
  feed_kg: 'kg',
  mortality: 'head',
};
const aliases: Record<string, string> = {
  water_depth: 'water_depth_cm',
  depth_cm: 'water_depth_cm',
  water_level_cm: 'water_depth_cm',
  wind: 'wind_ms',
  wind_speed: 'wind_ms',
  wind_speed_ms: 'wind_ms',
  temperature: 'temperature_c',
  temp_c: 'temperature_c',
  humidity: 'humidity_pct',
  relative_humidity: 'humidity_pct',
  rh_pct: 'humidity_pct',
  rain: 'rain_mm',
  rainfall_mm: 'rain_mm',
  battery: 'battery_v',
  bat_v: 'battery_v',
  do: 'dissolved_oxygen_mg_l',
  dissolved_oxygen: 'dissolved_oxygen_mg_l',
  water_temperature: 'water_temp_c',
};

export function devices(farm: Record<string, string> = {}, field: Record<string, string> = {}) {
  const collect = (sensors: Record<string, string>, scope: 'farm' | 'field') =>
    Object.entries(sensors).map(([key, id]) => ({ scope, id, metric: Object.hasOwn(aliases, key) ? aliases[key] : key }));
  return [...collect(field, 'field'), ...collect(farm, 'farm')].filter(
    ({ id, metric }, i, all) =>
      typeof id === 'string' &&
      id.trim() &&
      Object.hasOwn(units, metric) &&
      all.findIndex((s) => s.id === id && s.metric === metric) === i,
  );
}
export type Device = ReturnType<typeof devices>[number];

export function validReading(r: Reading & { unit: string }, device: Device, now: number) {
  if (
    (device.metric === 'humidity_pct' && (r.value < 0 || r.value > 100)) ||
    (r.value < 0 && !['water_depth_cm', 'temperature_c', 'water_temp_c'].includes(device.metric)) ||
    (r.unit === 'head' && !Number.isInteger(r.value)) ||
    r.unit !== units[device.metric] ||
    typeof r.source !== 'string' ||
    !r.source.trim() ||
    !/T.*(Z|[+-]\d\d:\d\d)$/.test(r.observed_at)
  )
    return 'invalid';
  return readingState(r, device.id, device.metric, now);
}

export function parcelReport<T extends { id: string }>(
  report: { farm_id: string; paddies?: T[] } | null | undefined,
  farm: string,
  parcel: string,
) {
  return report?.farm_id === farm ? report.paddies?.find((p) => p.id === parcel) : undefined;
}

function input(value: string) {
  const n = Number(value);
  return value.trim() && Number.isFinite(n) ? n : null;
}
const finite = (n: number) => (Number.isFinite(n) ? n : null);

export function impact(ha: number, depth: string, delta: string, price: string) {
  const mm = input(depth),
    kg = input(delta),
    unit = input(price);
  const water = ha > 0 && mm !== null ? finite(ha * mm * 10) : null;
  const harvest = ha > 0 && kg !== null ? finite(ha * kg) : null;
  const sales = harvest !== null && unit !== null && unit >= 0 ? finite(harvest * unit) : null;
  return { water, harvest, sales };
}
