import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildFarmMap } from '../../src/features/farm-simulation/lib/farmmap/farmMapData.ts';
import { ASEAN_BOUNDS } from '../../src/features/farm-simulation/lib/farmmap/farmMapRegions.ts';
import { VIEW_LIMIT } from '../../src/features/farm-simulation/lib/farmmap/aseanLimits.ts';
import { draftForPoi } from '../../src/features/farm-simulation/lib/farmmap/farmMapRoutes.ts';
import { nearestPoi } from '../../src/features/farm-simulation/lib/farmmap/farmMapSearch.ts';
import { isOldPrice, isRecorded, placeName, priceLine } from '../../src/features/farm-simulation/lib/farmmap/mmPlaces.ts';

interface Row { properties: { id: string; value: string | number | null; observed: string | null }; geometry: { coordinates: [number, number] } }
const reviewed = (layer: string): Row[] =>
  JSON.parse(readFileSync(new URL(`../../../../backend/agriquill/research/map_layers/${layer}.geojson`, import.meta.url), 'utf8')).features;
const map = buildFarmMap();
const inMyanmar = (type: string) => map.pois.filter((p) => p.type === type && p.country === 'Myanmar');

test('Myanmar shows exactly the reviewed markets and water points, and no invented ones', () => {
  assert.deepEqual(
    inMyanmar('market').map((p) => [p.id, p.lon, p.lat, p.type === 'market' ? p.price?.mmkKg : 0, p.type === 'market' ? p.price?.observed : 0]),
    reviewed('markets').map((f) => [f.properties.id, ...f.geometry.coordinates, f.properties.value, f.properties.observed]),
  );
  assert.deepEqual(
    inMyanmar('water').map((p) => [p.id, p.lon, p.lat, p.type === 'water' ? p.mapped : 0]),
    reviewed('water_points').map((f) => [f.properties.id, ...f.geometry.coordinates, f.properties.value]),
  );
});

test('a price always carries its date, and an old or missing one says so', () => {
  const line = priceLine({ mmkKg: 200, observed: '2011-01-15' });
  assert.match(line, /200 MMK\/kg · 2011-01-15/);
  assert.match(line, /old price/);
  assert.match(priceLine({ mmkKg: null, observed: null }), /No recorded/);
  const now = Date.parse('2027-01-01');
  assert.equal(isOldPrice('2026-01-15', now), false);
  assert.equal(isOldPrice('2025-12-15', now), true);
});

test('a farm in Myanmar finds its nearest recorded market, and every place can be a route end', () => {
  const farm = map.farms.find((f) => f.country === 'Myanmar');
  assert.ok(farm);
  const market = nearestPoi(map, farm, 'market');
  assert.ok(market && isRecorded(market.poi));
  for (const poi of [inMyanmar('market')[0], inMyanmar('water').at(-1)]) {
    assert.ok(poi && placeName(poi));
    const draft = draftForPoi(map, poi);
    assert.ok(draft.options.some((o) => o.id === draft.to));
    assert.ok(draft.options.length < 40);
  }
});

test('the map loads and can centre on every recorded place, from Rakhine to northern Kachin', () => {
  const recorded = map.pois.filter(isRecorded);
  assert.ok(recorded.some((p) => p.lat > 27));
  for (const box of [ASEAN_BOUNDS, VIEW_LIMIT]) {
    assert.ok(recorded.every((p) => p.lat >= box.s && p.lat <= box.n && p.lon >= box.w && p.lon <= box.e));
  }
});
