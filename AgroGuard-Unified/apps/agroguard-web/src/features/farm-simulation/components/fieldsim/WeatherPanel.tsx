import React from 'react';
import { Cloud, CloudFog, CloudLightning, CloudRain, Moon, Sun } from 'lucide-react';
import type { PreviewKind, WeatherNow } from '../../lib/farmview/weatherFx.ts';
import { weatherLabel } from '../../lib/farmmap/farmLive.ts';
import { weatherWord } from '../../lib/farmmap/farmMapText.ts';
import type { Loaded } from '../../lib/farmmap/farmLive.ts';
import type { WeatherNowEnvelope } from '../../lib/api.ts';
import { useT } from '../../lib/i18n.ts';
import { ChoiceTiles, type TileOption } from '../inputs/ChoiceTiles.tsx';

export type WeatherChoice = 'now' | PreviewKind;

interface WeatherPanelProps {
  live: Loaded<WeatherNowEnvelope>;
  reading: WeatherNow | null;
  retry: () => void;
  choice: WeatherChoice;
  onChoice: (choice: WeatherChoice) => void;
}

export const WeatherPanel: React.FC<WeatherPanelProps> = ({ live, reading, choice, onChoice, retry }) => {
  const t = useT();
  const options: TileOption<WeatherChoice>[] = [
    { value: 'clear', label: t('farmMap.farmView.wx.clear'), icon: <Sun size={16} /> },
    { value: 'rain', label: t('farmMap.farmView.wx.rain'), icon: <CloudRain size={16} /> },
    { value: 'storm', label: t('farmMap.farmView.wx.storm'), icon: <CloudLightning size={16} /> },
    { value: 'fog', label: t('farmMap.farmView.wx.fog'), icon: <CloudFog size={16} /> },
    { value: 'night', label: t('farmMap.farmView.wx.night'), icon: <Moon size={16} /> },
  ];
  const envelope = live.status === 'ready' ? live.value : null;
  const temperature = reading?.temperature_2m;
  const condition = reading?.weather_code == null ? null : weatherWord(weatherLabel(reading.weather_code).code);
  return (
    <details className="aq-fm-replica-weather" open>
      <summary><Cloud size={16} /> {t('farmMap.farmView.wx.title')}
        {temperature != null && <strong>{temperature.toFixed(1)} °C</strong>}
      </summary>
      <div aria-live="polite">
        {live.status === 'loading' ? <span>{t('farmMap.wx.loading')}</span> : reading ? (
          <>
            {condition && <strong>{t('farmMap.farmView.wx.line', { condition })}</strong>}
            <span>{t('farmMap.wx.windHumidity', { wind: reading.wind_speed_10m ?? '—', humidity: reading.relative_humidity_2m ?? '—' })}</span>
            {reading.precipitation !== null && <span>{t('farmMap.wx.rain')} · {reading.precipitation} mm</span>}
            <small>{envelope?.provider} · {envelope?.time?.replace('T', ' ')} {envelope?.timezone}</small>
          </>
        ) : (
          <>
            <span>{t(envelope?.stale ? 'farmMap.farmView.wx.stale' : 'farmMap.farmView.wx.unavailable')}</span>
            {envelope?.stale && <small>{envelope.time} {envelope.timezone} · {envelope.provider}</small>}
            <button type="button" className="aq-btn aq-btn-secondary" onClick={retry}>{t('farmMap.common.retry')}</button>
            <span>{t('farmMap.farmView.wx.preview')}</span>
            <ChoiceTiles label={t('farmMap.farmView.wx.pick')} value={choice} options={options} onChange={onChoice} />
          </>
        )}
      </div>
    </details>
  );
};
