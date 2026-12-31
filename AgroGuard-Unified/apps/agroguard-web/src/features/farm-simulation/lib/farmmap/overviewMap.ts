import type { Feature, FeatureCollection } from 'geojson';
import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import { isLang, tr, type Lang } from '../i18n.ts';
import outline from './asean-outline.json' with { type: 'json' };
import { COUNTRY_CODE } from './farmMapRegions.ts';
import type { Country } from './farmMapTypes.ts';
import { ex, getProp, zoomInterp } from './mapExpr.ts';
import { INK } from './overviewArt.ts';
import { riverLines } from './riverWatch.ts';

export const OVERVIEW_ZOOM = 5.4;

// Offsets from the country itself keep neighbouring scenes apart on a phone.
export const SCENE_AT: Record<Country, [number, number]> = {
  Myanmar: [95.9, 23.2],
  Thailand: [100.6, 16.4],
  Laos: [103.4, 20.6],
  Cambodia: [104.5, 12.5],
  Vietnam: [109.3, 10.2],
  Malaysia: [102, 4.5],
  Singapore: [106.4, 0.6],
  Indonesia: [110.6, -7],
  Philippines: [122.4, 13],
  Brunei: [113.2, 6.6],
  'Timor-Leste': [125.4, -10.2],
};

const LEADERS: [number, number][][] = [
  [[103.85, 1.3], [105.4, 0.8]],
  [[114.7, 4.7], [113.7, 5.9]],
];

const RIVERS: [number, number][][] = [
  [[100.1, 20.3], [102.1, 19.9], [101.7, 18.1], [102.6, 17.95], [103.6, 18.4], [104.8, 17.4], [104.75, 16.55], [105.8, 15.1], [105.95, 13.5], [106, 12.5], [104.95, 11.55], [105.8, 10.05], [106.6, 9.7]],
  [[100.1, 15.7], [100.45, 14.35], [100.5, 13.6]],
  [[112.9, 0.9], [111.5, 0.1], [110.1, 0], [109.2, -0.1]],
];

const line = (kind: string) => (coordinates: [number, number][]): Feature => ({ type: 'Feature', properties: { kind }, geometry: { type: 'LineString', coordinates } });

export function overviewData(): FeatureCollection {
  return { type: 'FeatureCollection', features: [...(outline as FeatureCollection).features, ...riverLines.features.filter((f) => f.properties?.river === 'Ayeyarwady').map((f) => ({ ...f, properties: { kind: 'river' } })), ...RIVERS.map(line('river')), ...LEADERS.map(line('leader'))] };
}

export const sceneId = (country: Country, farms: number, lang: Lang) => `ov-scene|${country}|${farms}|${lang}`;

export function readSceneId(id: string): { country: Country; farms: number; lang: Lang } | null {
  const [kind, country, farms, lang] = id.split('|');
  return kind === 'ov-scene' && country in SCENE_AT && isLang(lang) ? { country: country as Country, farms: Number(farms), lang } : null;
}

export const labelId = (text: string) => `ov-label|${text}`;
export const riverLabelId = (text: string) => `ov-river|${text}`;

export const overviewCredit = () => tr('farmMap.overview.credit');

// Chrome ships no Burmese or Khmer country names, so Intl would show English.
const NAMES: Partial<Record<Lang, Record<Country, string>>> = {
  my: { Myanmar: 'မြန်မာ', Thailand: 'ထိုင်း', Laos: 'လာအို', Cambodia: 'ကမ္ဘောဒီးယား', Vietnam: 'ဗီယက်နမ်', Malaysia: 'မလေးရှား', Singapore: 'စင်ကာပူ', Indonesia: 'အင်ဒိုနီးရှား', Philippines: 'ဖိလစ်ပိုင်', Brunei: 'ဘရူနိုင်း', 'Timor-Leste': 'အရှေ့တီမော' },
  km: { Myanmar: 'មីយ៉ាន់ម៉ា', Thailand: 'ថៃ', Laos: 'ឡាវ', Cambodia: 'កម្ពុជា', Vietnam: 'វៀតណាម', Malaysia: 'ម៉ាឡេស៊ី', Singapore: 'សិង្ហបុរី', Indonesia: 'ឥណ្ឌូនេស៊ី', Philippines: 'ហ្វីលីពីន', Brunei: 'ប្រ៊ុយណេ', 'Timor-Leste': 'ទីម័រឡេស្តេ' },
};

export function countryName(country: Country, locale: Lang): string {
  if (locale === 'en') return country;
  const own = NAMES[locale]?.[country];
  if (own) return own;
  return new Intl.DisplayNames([locale], { type: 'region', style: 'short' }).of(COUNTRY_CODE[country])?.replace(/ *\(.*\)/, '') ?? country;
}

const LAND = ex('match', getProp('country'), 'Myanmar', '#f2c85b', ['Laos', 'Brunei'], '#a9cc86', ['Cambodia', 'Timor-Leste', 'Singapore'], '#e6dd9a', ['Vietnam', 'Indonesia'], '#b9d58d', ['Thailand', 'Malaysia', 'Philippines'], '#d2e09b', '#d3ddd0');

export function overviewLayers(): LayerSpecification[] {
  const fade = zoomInterp(4.7, 1, OVERVIEW_ZOOM, 0);
  const shape = ex('has', 'country');
  const kind = (name: string) => ex('==', getProp('kind'), name);
  const stroke = (id: string, filter: ExpressionSpecification, color: string | ExpressionSpecification, width: number | ExpressionSpecification): LayerSpecification => ({
    id, type: 'line', source: 'overview', maxzoom: OVERVIEW_ZOOM, filter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width, 'line-opacity': fade },
  });
  return [
    { id: 'ov-sea', type: 'background', maxzoom: OVERVIEW_ZOOM, paint: { 'background-color': '#7fc3c1', 'background-opacity': fade } },
    { id: 'ov-acheik', type: 'background', maxzoom: OVERVIEW_ZOOM, paint: { 'background-pattern': 'ov-acheik', 'background-opacity': zoomInterp(4.7, 0.45, OVERVIEW_ZOOM, 0) } },
    stroke('ov-shallow', shape, '#a2d7d1', zoomInterp(3, 15, 5, 26)),
    stroke('ov-ripple', shape, '#66afb0', zoomInterp(3, 9, 5, 15)),
    stroke('ov-shore', shape, '#c6e9e0', zoomInterp(3, 7, 5, 12.5)),
    { id: 'ov-land', type: 'fill', source: 'overview', maxzoom: OVERVIEW_ZOOM, filter: shape, paint: { 'fill-color': LAND, 'fill-opacity': fade } },
    stroke('ov-river-bank', kind('river'), INK, zoomInterp(3, 2.6, 5, 5)),
    stroke('ov-river', kind('river'), '#8fd0cd', zoomInterp(3, 1.4, 5, 3.2)),
    stroke('ov-border', shape, ex('case', getProp('asean'), INK, '#a3b3a8'), ex('case', getProp('asean'), 1.5, 0)),
    stroke('ov-leader', kind('leader'), INK, 1.4),
  ];
}
