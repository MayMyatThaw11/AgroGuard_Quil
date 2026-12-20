import type { WeatherNowEnvelope } from './api.ts';

export type PointWeather = WeatherNowEnvelope & {
  utc_offset_seconds?: number;
  elevation_m?: number;
};

export function pointReading(report: PointWeather, lat: number, lon: number, now: number) {
  if (
    !report?.current ||
    report.stale !== false ||
    !report.source ||
    !report.time ||
    !Number.isInteger(report.utc_offset_seconds) ||
    Math.abs(report.utc_offset_seconds!) > 50400 ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(report.time)
  )
    return null;
  const timestamp = Date.parse(report.time + 'Z') - report.utc_offset_seconds! * 1000;
  const age = now - timestamp;
  if (!Number.isFinite(age) || age < 0 || age >= 3600000) return null;
  let params: URLSearchParams;
  try {
    params = new URL(report.source.url).searchParams;
  } catch {
    return null;
  }
  for (const [name, expected] of [
    ['latitude', lat],
    ['longitude', lon],
  ] as const) {
    const source = params.get(name);
    if (
      !source ||
      !Number.isFinite(Number(source)) ||
      Math.abs(Number(source) - expected) > 0.00506
    )
      return null;
  }
  const { temperature_2m: temp, precipitation: rain, wind_speed_10m: wind } = report.current;
  if (typeof temp !== 'number' || !Number.isFinite(temp) || report.units?.temperature_2m !== '°C')
    return null;
  return {
    timestamp,
    temp,
    rain:
      typeof rain === 'number' &&
      Number.isFinite(rain) &&
      rain >= 0 &&
      report.units.precipitation === 'mm' &&
      report.interval_s &&
      report.interval_s > 0
        ? rain
        : null,
    wind:
      typeof wind === 'number' &&
      Number.isFinite(wind) &&
      wind >= 0 &&
      report.units.wind_speed_10m === 'm/s'
        ? wind
        : null,
    elevation: Number.isFinite(report.elevation_m) ? report.elevation_m : null,
  };
}

export function waterPreview(depthCm: string, changeCm: string) {
  if (!depthCm.trim() || !changeCm.trim()) return null;
  const depth = Number(depthCm),
    change = Number(changeCm);
  if (!Number.isFinite(depth + change) || depth < 0) return null;
  return Math.max(0, depth + change);
}

export function irrigationVolume(areaHa: string, targetMm: string, effectiveRainMm: string) {
  const values = [areaHa, targetMm, effectiveRainMm];
  if (
    values.some((v) => !v.trim() || !Number.isFinite(Number(v)) || Number(v) < 0) ||
    Number(areaHa) === 0
  )
    return null;
  const volume = 10 * Number(areaHa) * Math.max(0, Number(targetMm) - Number(effectiveRainMm));
  return Number.isFinite(volume) ? volume : null;
}
