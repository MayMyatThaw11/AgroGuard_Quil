import { sunAt } from './sun.ts';

export const YANGON = { lat: 16.8409, lon: 96.1735 };

export type SkyPhase = 'night' | 'sunrise' | 'day' | 'sunset';

export interface YangonSky {
  phase: SkyPhase;
  x: number;
  y: number;
}

const DAWN_DEG = -6;
const DAY_DEG = 10;
const HIGH_DEG = 60;
const LEFT = 30;
const RIGHT = 84;
const TOP = 24;
const HORIZON = 82;

export function yangonSky(when: Date): YangonSky {
  const { elevationDeg } = sunAt(YANGON.lat, YANGON.lon, when);
  const solarHour = (when.getUTCHours() + when.getUTCMinutes() / 60 + YANGON.lon / 15) % 24;
  const across = Math.min(1, Math.max(0, (solarHour - 6) / 12));
  const phase = elevationDeg < DAWN_DEG ? 'night' : elevationDeg >= DAY_DEG ? 'day' : solarHour < 12 ? 'sunrise' : 'sunset';
  const drop = elevationDeg < 0 ? -elevationDeg * 3 : (-Math.min(elevationDeg, HIGH_DEG) / HIGH_DEG) * (HORIZON - TOP);
  return { phase, x: LEFT + across * (RIGHT - LEFT), y: Math.min(110, HORIZON + drop) };
}
