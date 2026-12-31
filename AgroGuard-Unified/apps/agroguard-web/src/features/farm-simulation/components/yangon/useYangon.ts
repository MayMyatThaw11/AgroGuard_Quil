import { useEffect, useMemo, useState } from 'react';
import { weatherLabel } from '../../lib/farmmap/farmLive.ts';
import { weatherWord } from '../../lib/farmmap/farmMapText.ts';
import { YANGON, yangonSky, type SkyPhase, type YangonSky } from '../../lib/farmmap/yangonSky.ts';
import { effectsFor, toWeatherNow, type Fx } from '../../lib/farmview/weatherFx.ts';
import { useWeatherNow } from '../fieldsim/useFarmFacts.ts';

export interface YangonNow {
  sky: YangonSky;
  fx: Fx;
  label: string;
  source: string | undefined;
}

const PHASES: Record<SkyPhase, readonly [string, string]> = {
  night: ['Night', 'ည'],
  sunrise: ['Sunrise', 'နေထွက်ချိန်'],
  day: ['Daytime', 'နေ့ခင်း'],
  sunset: ['Sunset', 'နေဝင်ချိန်'],
};

const NO_WEATHER = effectsFor(null, false);

export function useYangonSky(): Pick<YangonNow, 'sky' | 'fx'> {
  const [minute, setMinute] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setMinute(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const sky = useMemo(() => yangonSky(new Date(minute)), [minute]);
  return { sky, fx: NO_WEATHER };
}

export function useYangon(my: boolean): YangonNow {
  const { sky } = useYangonSky();
  const { reading } = useWeatherNow(YANGON.lat, YANGON.lon);
  const envelope = reading.status === 'ready' ? reading.value : null;
  const now = useMemo(() => (envelope ? toWeatherNow(envelope) : null), [envelope]);
  const fx = useMemo(() => effectsFor(now, false), [now]);
  const time = envelope?.time?.slice(11, 16);
  const weather = now
    ? [now.temperature_2m === null ? null : `${Math.round(now.temperature_2m)}°C`, now.weather_code === null ? null : weatherWord(weatherLabel(now.weather_code).code), envelope?.stale && time ? (my ? `${time} က အခြေအနေ` : `as of ${time}`) : null].filter(Boolean).join(' ')
    : reading.status === 'loading'
      ? null
      : my ? 'ရာသီဥတု မရရှိနိုင်ပါ' : 'weather not available';
  return {
    sky,
    fx,
    label: [my ? 'ရန်ကုန်' : 'Yangon', PHASES[sky.phase][my ? 1 : 0], weather].filter(Boolean).join(' · '),
    source: now ? [envelope?.provider, time].filter(Boolean).join(' · ') : undefined,
  };
}
