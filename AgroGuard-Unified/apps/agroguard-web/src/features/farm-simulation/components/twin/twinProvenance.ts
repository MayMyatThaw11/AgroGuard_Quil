import type { SourceStatus } from '../../lib/livetwin/twinStore.ts';

export interface TwinProvenance {
  records: string;
  weather: string;
  weatherTone: 'accent' | 'warning' | 'alert' | 'neutral';
}

export function twinProvenance(source: 'api' | 'fixture' | null, mode: string, forecast: SourceStatus['status']): TwinProvenance {
  const records = source === 'api' ? 'Farms from your API' : source === 'fixture' ? 'Example farms' : 'Farm records not loaded';
  if (mode !== 'live') return { records, weather: 'Simulated weather', weatherTone: 'warning' };
  if (forecast === 'error') return { records, weather: 'Live weather unavailable', weatherTone: 'alert' };
  if (forecast !== 'ok') return { records, weather: 'Weather not loaded yet', weatherTone: 'neutral' };
  return { records, weather: 'Open-Meteo forecast', weatherTone: 'accent' };
}
