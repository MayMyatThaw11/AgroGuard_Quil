import { test } from 'node:test';
import assert from 'node:assert/strict';
import { basemapStyle } from '../../src/features/farm-simulation/lib/farmmap/basemapTheme.ts';
import { getFarmMap } from '../../src/features/farm-simulation/lib/farmmap/farmMapData.ts';
import { ASEAN_BOXES } from '../../src/features/farm-simulation/lib/farmmap/aseanLimits.ts';
import { OVERVIEW_ZOOM } from '../../src/features/farm-simulation/lib/farmmap/dataLayersTheme.ts';
import { patches, sceneSvg } from '../../src/features/farm-simulation/lib/farmmap/overviewArt.ts';
import { SCENE_AT, countryName, overviewData, readSceneId, sceneId } from '../../src/features/farm-simulation/lib/farmmap/overviewMap.ts';

const countries = Object.keys(ASEAN_BOXES) as (keyof typeof ASEAN_BOXES)[];

test('the overview draws every ASEAN country from data inside the app', () => {
  const drawn = overviewData().features.filter((f) => f.properties?.asean).map((f) => f.properties?.country).sort();
  assert.deepEqual(drawn, [...countries].sort());
  const style = basemapStyle();
  assert.equal(typeof (style.sources.overview as { data: unknown }).data, 'object');
  const local = style.layers.filter((l) => l.id.startsWith('ov-'));
  assert.ok(local.length >= 4);
  local.forEach((l) => {
    assert.ok(!('source' in l) || l.source === 'overview', `${l.id} needs an outside server`);
    assert.equal(l.maxzoom, OVERVIEW_ZOOM);
  });
});

test('roads, borders and place names wait until the overview drawing fades', () => {
  const style = basemapStyle();
  ['road-motorway', 'road-major', 'boundary-country', 'place-city', 'place-country', 'water-name'].forEach((id) => {
    const layer = style.layers.find((l) => l.id === id);
    assert.ok((layer?.minzoom ?? 0) >= 5, `${id} shows on the overview`);
  });
});

test('each country with farms has its own scene, close to that country', () => {
  const drawings = new Set<string>();
  getFarmMap().countries.forEach(({ country, n }) => {
    drawings.add(sceneSvg(country, n).replace(/<g class="plots">.*?<\/g>/, ''));
    const [lon, lat] = SCENE_AT[country];
    const box = ASEAN_BOXES[country];
    assert.ok(lon > box.w - 3 && lon < box.e + 3 && lat > box.s - 3 && lat < box.n + 3, country);
  });
  assert.equal(drawings.size, getFarmMap().countries.length);
});

test('more farms never draw fewer field patches', () => {
  const steps = [1, 2, 5, 6, 20, 21, 50, 51, 500].map(patches);
  assert.deepEqual(steps, [1, 2, 2, 3, 3, 4, 4, 6, 6]);
});

test('country names follow the chosen language, even though Chrome has no Burmese or Khmer names', (t) => {
  const Names = Intl.DisplayNames;
  t.mock.method(Intl, 'DisplayNames', function (locales: string[], options: Intl.DisplayNamesOptions) {
    return new Names(locales.map((l) => (['my', 'km'].includes(l) ? 'en' : l)), options);
  });
  countries.forEach((country) => {
    assert.match(countryName(country, 'my'), /^[\u1000-\u109f]+$/);
    assert.match(countryName(country, 'km'), /^[\u1780-\u17ff]+$/);
  });
  assert.equal(countryName('Myanmar', 'en'), 'Myanmar');
  assert.equal(countryName('Myanmar', 'my'), 'မြန်မာ');
  assert.notEqual(countryName('Thailand', 'my'), 'Thailand');
});

test('a country picture id carries what the picture needs', () => {
  assert.deepEqual(readSceneId(sceneId('Timor-Leste', 7, 'my')), { country: 'Timor-Leste', farms: 7, lang: 'my' });
  assert.equal(readSceneId('ov-scene|Atlantis|7|my'), null);
  assert.equal(readSceneId('aq-wave'), null);
});
