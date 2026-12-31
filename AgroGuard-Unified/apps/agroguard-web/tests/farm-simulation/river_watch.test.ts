import assert from 'node:assert/strict';
import test from 'node:test';
import type { FeatureCollection } from 'geojson';
import towns from '../../src/features/farm-simulation/lib/farmmap/mm-townships.json' with { type: 'json' };
import { divisionShapes, isDivision, withHeights, type TownProps } from '../../src/features/farm-simulation/lib/farmmap/mmFarmland.ts';
import { STATION_DIVISION, lowestTowns, riverLines, stationView, watchSummary, type RiverStation } from '../../src/features/farm-simulation/lib/farmmap/riverWatch.ts';

const station = (over: Partial<RiverStation> = {}): RiverStation => ({
  id: 'pyay', name: 'Pyay', my: 'ပြည်', river: 'Ayeyarwady', lat: 18.82, lon: 95.21, danger_cm: 2900,
  gauge_2015_cm: 2962, level: 'low', chance: 0, first_date: null, now_pct: 12, ...over,
});

test('the forecast view repeats the server level and never upgrades a missing one to safe', () => {
  assert.equal(stationView(station({ level: 'high', first_date: '2026-08-03' }), false).level, 'high');
  assert.equal(stationView(station({ level: 'unknown', now_pct: null }), false).level, 'unknown');
  assert.equal(stationView(station({ level: 'unknown', now_pct: null }), false).fill, null);
});

test('the 2015 view goes by the official gauge, not the model', () => {
  const view = stationView(station(), true);
  assert.equal(view.level, 'high');
  assert.equal(view.overCm, 62);
  assert.equal(stationView(station({ danger_cm: 3000 }), true).level, 'watch');
  assert.equal(stationView(station({ danger_cm: 3300 }), true).level, 'low');
  assert.equal(stationView(station({ danger_cm: 2962 }), true).level, 'watch', 'exactly at the level is not over it');
});

test('the summary counts unknown towns apart from quiet ones', () => {
  const rows = [station({ level: 'high' }), station({ level: 'watch' }), station(), station({ level: 'unknown' })];
  assert.deepEqual(watchSummary(rows, false), { high: 1, watch: 1, low: 1, unknown: 1 });
});

test('low land is ranked by share, and one region can be picked', () => {
  const rows = withHeights(towns as FeatureCollection).features.map((f) => f.properties as TownProps);
  assert.equal(rows.length, 330);
  assert(rows.every((r) => Number.isInteger(r.low) && r.low >= 0 && r.low <= 100 && Number.isInteger(r.height)));
  const all = lowestTowns(rows, null);
  assert.equal(all.length, 5);
  assert.equal(all[0].division, 'Ayeyarwady');
  assert(all.every((r, i) => i === 0 || all[i - 1].low >= r.low));
  assert(lowestTowns(rows, 'Yangon').every((r) => r.division === 'Yangon'));
  assert.deepEqual(lowestTowns(rows, 'Shan'), [], 'a hill state has no low land to list');
});

test('every river town belongs to a real region and the main rivers are drawn', () => {
  assert.equal(Object.keys(STATION_DIVISION).length, 17);
  assert(Object.values(STATION_DIVISION).every(isDivision));
  const rivers = riverLines.features.map((f) => f.properties?.river);
  for (const name of ['Ayeyarwady', 'Chindwin', 'Sittaung', 'Thanlwin']) assert(rivers.includes(name), name);
  assert.equal(divisionShapes.features.length, 15);
});
