import { cloudCount, type Fx, type Precip } from './farmview/weatherFx.ts';

export interface RiverMotion {
  waveSeconds: number;
  waveHeight: number;
  /** Degrees the palms and rice bend. */
  sway: number;
  /** 1 when the wind blows towards the east, drawn to the right. */
  direction: 1 | -1;
  gusts: boolean;
  rain: Precip;
  clouds: number;
}

const GUST_BEAUFORT = 3;

/** How the river scene moves. Live weather is only true for today, so other days get a light breeze. */
export function riverMotion(fx: Fx | null, today: boolean): RiverMotion {
  const force = today && fx?.beaufort != null ? fx.beaufort : 1;
  const live = today && fx?.available ? fx : null;
  return {
    waveSeconds: Math.max(1.4, 6 - force * 0.6),
    waveHeight: Math.min(3.6, 1 + force * 0.35),
    sway: Math.min(9, 1 + force),
    direction: live?.driftDeg != null && live.driftDeg > 180 ? -1 : 1,
    gusts: force >= GUST_BEAUFORT,
    rain: live?.precip ?? 'none',
    clouds: live ? Math.min(3, cloudCount(live.cloud, true)) : 0,
  };
}
