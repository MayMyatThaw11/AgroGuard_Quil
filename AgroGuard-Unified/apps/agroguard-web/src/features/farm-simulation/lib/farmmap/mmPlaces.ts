import { activeLocale, getLang, tr } from '../i18n.ts';
import { haversineKm } from './farmMapRandom.ts';
import type { Anchor, MarketPoi, Poi, WaterPoi } from './farmMapTypes.ts';
import places from './mm-places.json' with { type: 'json' };

type MarketRow = [id: string, name: string, state: string, lat: number, lon: number, mmkKg: number | null, observed: string | null];
type WaterRow = [id: string, kind: NonNullable<WaterPoi['mapped']>, name: string | null, nameMy: string | null, lat: number, lon: number];

const OLD_PRICE_MS = 365 * 86_400_000;

// Routes and distances start from a town, so each place joins the nearest one.
const nearest = (anchors: readonly Anchor[], at: { lat: number; lon: number }) =>
  anchors.reduce((best, a) => (haversineKm(a, at) < haversineKm(best, at) ? a : best)).id;

export function myanmarPlaces(all: readonly Anchor[]): Poi[] {
  const anchors = all.filter((a) => a.country === 'Myanmar');
  const markets = (places.markets as MarketRow[]).map(([id, label, town, lat, lon, mmkKg, observed]): MarketPoi => ({
    id, label, town, lat, lon, country: 'Myanmar', icon: 'store', anchor: nearest(anchors, { lat, lon }),
    type: 'market', crop: 'rice', hours: null, price: { mmkKg, observed },
  }));
  const water = (places.water as WaterRow[]).map(([id, mapped, name, labelMy, lat, lon]): WaterPoi => ({
    id, label: name ?? '', labelMy, town: '', lat, lon, country: 'Myanmar', icon: 'waves', anchor: nearest(anchors, { lat, lon }),
    type: 'water', level: null, mapped,
  }));
  return [...markets, ...water];
}

export const isRecorded = (poi: Poi): boolean => (poi.type === 'market' && !!poi.price) || (poi.type === 'water' && !!poi.mapped);

export function placeName(poi: Poi): string {
  if (poi.type !== 'water' || !poi.mapped) return poi.label;
  return (getLang() === 'my' && poi.labelMy) || poi.label || tr(`farmMap.poi.${poi.mapped}`);
}

export const placeArea = (poi: Poi): string => [poi.town, poi.country].filter(Boolean).join(', ');

export const isOldPrice = (observed: string, nowMs: number): boolean => nowMs - Date.parse(observed) > OLD_PRICE_MS;

export function priceLine(price: NonNullable<MarketPoi['price']>): string {
  if (price.mmkKg === null || !price.observed) return tr('farmMap.poi.priceNone');
  const line = `${tr('farmMap.poi.ricePrice')}: ${price.mmkKg.toLocaleString(activeLocale())} MMK/kg · ${price.observed}`;
  return isOldPrice(price.observed, Date.now()) ? `${line} · ${tr('farmMap.poi.priceOldShort')}` : line;
}
