import { useEffect, useState } from 'react';
import { getNearestVolcano, getRisk, getWeatherNow, type FarmRisk, type VolcanoNear, type WeatherNowEnvelope } from '../../lib/api.ts';
import { useLoaded, type Loaded } from '../../lib/farmmap/farmLive.ts';

const WEATHER_TTL_MS = 10 * 60 * 1000;
const volcanoCache = new Map<string, Promise<VolcanoNear>>();
const weatherCache = new Map<string, { at: number; value: Promise<WeatherNowEnvelope> }>();

const keyOf = (lat: number, lon: number) => `${lat.toFixed(4)},${lon.toFixed(4)}`;

export function useVolcano(lat: number, lon: number): Loaded<VolcanoNear> {
  return useLoaded(() => {
    const key = keyOf(lat, lon);
    let hit = volcanoCache.get(key);
    if (!hit) {
      hit = getNearestVolcano(lat, lon);
      hit.catch(() => volcanoCache.delete(key));
      volcanoCache.set(key, hit);
    }
    return hit;
  }, [lat, lon]);
}

export function useWeatherNow(lat: number, lon: number) {
  const key = keyOf(lat, lon);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<{ key: string; reading: Loaded<WeatherNowEnvelope> }>();
  useEffect(() => {
    let alive = true;
    let timer: number;
    const poll = async () => {
      let entry = weatherCache.get(key);
      if (!entry || Date.now() - entry.at >= WEATHER_TTL_MS) {
        entry = { at: Date.now(), value: getWeatherNow(lat, lon) };
        weatherCache.set(key, entry);
      }
      let delay = 60000;
      try {
        const value = await entry.value;
        if (value.current && !value.stale) delay = Math.max(1000, WEATHER_TTL_MS - (Date.now() - entry.at));
        else if (weatherCache.get(key) === entry) weatherCache.delete(key);
        if (alive) setState({ key, reading: { status: 'ready', value } });
      } catch {
        if (weatherCache.get(key) === entry) weatherCache.delete(key);
        if (alive) setState({ key, reading: { status: 'error', error: 'Weather unavailable' } });
      }
      if (alive) timer = window.setTimeout(poll, delay);
    };
    void poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [key, lat, lon, refresh]);
  const retry = () => {
    weatherCache.delete(key);
    setState(undefined);
    setRefresh(n => n + 1);
  };
  const reading: Loaded<WeatherNowEnvelope> = state?.key === key ? state.reading : { status: 'loading' };
  return { reading, retry };
}

export function useRisk(farmId: string, enabled: boolean): Loaded<FarmRisk | null> {
  return useLoaded(() => (enabled ? getRisk(farmId) : Promise.resolve(null)), [farmId, enabled]);
}
