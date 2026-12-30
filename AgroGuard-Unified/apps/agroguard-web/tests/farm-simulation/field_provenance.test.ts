import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileParcel, generatedParcel } from '../../src/features/farm-simulation/components/onboard/boundaryImport.ts';
import { boundaryLabel } from '../../src/features/farm-simulation/components/onboard/boundaryLabel.ts';
import { readingState } from '../../src/features/farm-simulation/components/readingState.ts';
import { twinProvenance } from '../../src/features/farm-simulation/components/twin/twinProvenance.ts';

const RING = [[96.325, 16.631], [96.326, 16.631], [96.326, 16.632], [96.325, 16.632], [96.325, 16.631]];
const feature = (ring: unknown, name = 'North') => JSON.stringify({ type: 'Feature', properties: { name }, geometry: { type: 'Polygon', coordinates: [ring] } });

test('an imported outline keeps its own corners and measured area', () => {
  const out = fileParcel(feature(RING));
  assert.ok('parcel' in out);
  assert.deepEqual(out.parcel.polygonCoords, RING);
  assert.ok(out.parcel.areaHectares > 1.1 && out.parcel.areaHectares < 1.25, String(out.parcel.areaHectares));
  assert.equal(out.parcel.source, 'custom-geojson');
  assert.match(out.parcel.region, /not reviewed/);
  const again = fileParcel(feature(RING));
  assert.ok('parcel' in again);
  assert.equal(again.parcel.id, out.parcel.id);
});

test('an unusable outline is refused with a reason and no default field', () => {
  const crossed = [[96.325, 16.631], [96.326, 16.632], [96.326, 16.631], [96.325, 16.632], [96.325, 16.631]];
  for (const text of ['{', '[]', feature([[96, 16], [96, 17]]), feature([...RING.slice(0, 2), ['x', 1], RING[4]]), feature(crossed), feature(RING.map(([lon]) => [lon, 95]))]) {
    const out = fileParcel(text);
    assert.ok('error' in out && out.error.length > 10, text);
  }
});

test('a generated outline is labelled and blank coordinates never become a default place', () => {
  const ok = generatedParcel('Test', '16.6', '96.3', '2', 'lowland-delta');
  assert.ok('parcel' in ok);
  assert.match(ok.parcel.region, /Generated outline/);
  for (const [lat, lon, area] of [['', '96', '2'], ['16', 'x', '2'], ['16', '96', '0'], ['91', '96', '2']]) {
    assert.ok('error' in generatedParcel('Test', lat, lon, area, 'lowland-delta'));
  }
});

test('example, generated, file, drawn, map-suggested and reviewed outlines all read differently', () => {
  const kinds = ['example', 'generated', 'file', 'drawn', 'suggested', 'reviewed'] as const;
  assert.equal(new Set(kinds.map((k) => boundaryLabel(k, false))).size, kinds.length);
  assert.equal(new Set(kinds.map((k) => boundaryLabel(k, true))).size, kinds.length);
});

test('a missing, stale or faulty reading is never shown as current', () => {
  assert.equal(readingState(false, null), 'missing');
  assert.equal(readingState(true, { status: 'ok', issues: [] }), 'current');
  assert.equal(readingState(true, { status: 'attention', issues: ['stale: last lorawan reading 9 h ago'] }), 'stale');
  assert.equal(readingState(true, { status: 'attention', issues: ['stuck: last 6 sensor readings identical'] }), 'check');
  assert.equal(readingState(true, null), 'check');
});

test('fixture records, simulated weather, live weather and failed weather keep separate labels', () => {
  const read = (source: 'api' | 'fixture' | null, mode: string, forecast: 'ok' | 'error' | 'loading' | 'idle') => twinProvenance(source, mode, forecast);
  assert.equal(read('fixture', 'live', 'ok').records, 'Example farms');
  assert.equal(read('api', 'live', 'ok').records, 'Farms from your API');
  assert.equal(read(null, 'live', 'ok').records, 'Farm records not loaded');
  const weather = [read('api', 'live', 'ok'), read('api', 'storm', 'ok'), read('api', 'live', 'error'), read('api', 'live', 'loading')].map((r) => r.weather);
  assert.equal(new Set(weather).size, 4);
  assert.match(weather[1], /Simulated/);
  assert.match(weather[2], /unavailable/);
});

test('the profile command names the data it fetches', () => {
  const source = readFileSync(new URL('../../src/features/farm-simulation/components/CommandPalette.tsx', import.meta.url), 'utf8');
  assert.match(source, /title: 'Refresh soil and weather profile', icon: Satellite, run: props\.onFetchSatellite/);
  assert.doesNotMatch(source, /Load example data/);
});
