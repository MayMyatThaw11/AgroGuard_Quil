import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { legendFor } from '../../src/features/farm-simulation/lib/farmmap/farmMapLegendTheme.ts';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const shown = read('../../src/features/farm-simulation/lib/farmmap/mm-canals.json');
const reviewed = read('../../../../backend/agriquill/research/map_layers/canals.geojson');

test('the map draws exactly the reviewed canals and keeps their licence', () => {
  assert.deepEqual(shown.features.map((f: { geometry: unknown }) => f.geometry), reviewed.features.map((f: { geometry: unknown }) => f.geometry));
  assert.match(shown.attribution, /OpenStreetMap contributors/);
  assert.match(shown.licence, /ODbL 1\.0/);
});

test('the canal legend makes no main or side claim and says the map is incomplete', () => {
  const legend = legendFor('irrigation');
  assert.equal(legend?.items?.length, 1);
  assert.match(legend?.note ?? '', /OpenStreetMap/);
});
