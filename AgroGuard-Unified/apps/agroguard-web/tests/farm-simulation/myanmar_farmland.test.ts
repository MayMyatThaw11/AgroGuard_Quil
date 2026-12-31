import { test } from 'node:test';
import assert from 'node:assert/strict';
import crops from '../../src/features/farm-simulation/lib/farmmap/mm-division-crops.json' with { type: 'json' };
import divisions from '../../src/features/farm-simulation/lib/farmmap/mm-divisions.json' with { type: 'json' };
import towns from '../../src/features/farm-simulation/lib/farmmap/mm-townships.json' with { type: 'json' };
import { CROP_NAMES, DIVISIONS, acresText, divisionFacts, type TownProps } from '../../src/features/farm-simulation/lib/farmmap/mmFarmland.ts';

const rows = towns.features.map((f) => f.properties as TownProps);

test('Myanmar is split into 7 states, 7 regions and the union territory', () => {
  const kinds = DIVISIONS.map((d) => d.kind);
  assert.deepEqual(['state', 'region', 'union_territory'].map((k) => kinds.filter((v) => v === k).length), [7, 7, 1]);
  const names = DIVISIONS.map((d) => d.id).sort();
  assert.deepEqual(divisions.features.map((f) => f.properties.division).sort(), names);
  assert.deepEqual(Object.keys(crops.divisions).sort(), names);
  assert.deepEqual([...new Set(rows.map((r) => r.division))].sort(), names);
});

test('all 330 townships carry a measured share and never more than all of their land', () => {
  assert.equal(rows.length, 330);
  assert.equal(new Set(rows.map((r) => r.id)).size, 330);
  rows.forEach((r) => assert.ok(r.share !== null && r.share >= 0 && r.share <= 100, r.name));
  assert.equal(rows.filter((r) => r.division === 'Naypyidaw').length, 8);
});

test('a region lists its own townships from most to least cropland', () => {
  const facts = divisionFacts(rows, 'Ayeyarwady');
  assert.equal(facts.top[0].name, 'Labutta');
  assert.equal(facts.top.length, 5);
  assert.ok(facts.top.every((t, i, all) => t.division === 'Ayeyarwady' && (!i || all[i - 1].cropHa! >= t.cropHa!)));
  assert.equal(facts.count, 26);
  assert.ok(facts.share > 40 && facts.share < 80);
});

test('crop ranking keeps the sesame season that validation once dropped', () => {
  assert.equal(crops.year, '2023-2024');
  assert.equal(crops.divisions.Magway[0].crop, 'sesame');
  assert.ok(['tea', 'coffee', 'rubber'].every((c) => crops.leftOut.includes(c)));
  Object.values(crops.divisions).flat().forEach(({ crop }) => assert.ok(CROP_NAMES[crop], `${crop} has no name`));
});

test('acres read naturally in both languages', () => {
  assert.equal(acresText(5225220, false), '5.23 million acres');
  assert.equal(acresText(57650, false), '57,650 acres');
  assert.equal(acresText(5225220, true), '52.3 သိန်း ဧက');
  assert.equal(acresText(57650, true), '57,650 ဧက');
});
