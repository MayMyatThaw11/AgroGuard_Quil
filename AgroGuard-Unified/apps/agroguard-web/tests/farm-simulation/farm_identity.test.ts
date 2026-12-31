import test from 'node:test';
import assert from 'node:assert/strict';
import { askedPlace, farmPlace, fieldFeature, markFarm, type FarmPlace } from '../../src/features/farm-simulation/lib/farmIdentity.ts';
import { fromExample, fromOwn, mainField } from '../../src/features/farm-simulation/lib/farmview/farmTarget.ts';
import { getFarmMap } from '../../src/features/farm-simulation/lib/farmmap/farmMapData.ts';
import { ownFarmsNotice } from '../../src/features/farm-simulation/lib/farmmap/ownFarms.ts';

const place = (farmId: string, parcelId: string | null = null): FarmPlace => ({
  kind: 'own', farmId, label: farmId, parcelId, contract: 'sha-1',
});

test('header and export follow the farm shown by the open view', () => {
  const chosen = { opened: 'farm_ops', onMap: place('farm_map', 'F-09'), inCase: place('farm_case', 'F-02') };
  assert.equal(farmPlace({ ...chosen, view: 'farm-map' }).farmId, 'farm_map');
  assert.equal(farmPlace({ ...chosen, view: 'ops' }).farmId, 'farm_ops');
  assert.deepEqual(farmPlace({ ...chosen, view: 'workflow' }), chosen.inCase);
});

test('with no selection the opened farm is named without inventing a parcel', () => {
  const shown = farmPlace({ view: 'workflow', opened: 'farm_a', onMap: null, inCase: null });
  assert.equal(shown.farmId, 'farm_a');
  assert.equal(shown.parcelId, null);
  assert.equal(shown.kind, null);
});

test('an export is a closed GeoJSON polygon carrying the same farm, parcel and contract', () => {
  const target = { kind: 'own' as const, id: 'farm_a', contract: 'sha-1', fields: [{ id: 'F-01', ring: [[16, 95], [16, 96], [17, 96]] as [number, number][] }] };
  const feature = fieldFeature(place('farm_a', 'F-01'), target);
  assert.deepEqual(feature?.geometry.coordinates, [[[95, 16], [96, 16], [96, 17], [95, 16]]]);
  assert.equal(feature?.properties.farm_id, 'farm_a');
  assert.equal(feature?.properties.contract_hash, 'sha-1');
  assert.equal(fieldFeature(place('farm_b', 'F-01'), target), null);
  assert.equal(fieldFeature(place('farm_a', 'F-02'), target), null);
  assert.equal(fieldFeature({ ...place('farm_a', 'F-01'), contract: 'sha-2' }, target), null);
});

test('a slow contract list is loading, never an empty farm list', () => {
  assert.equal(ownFarmsNotice({ loaded: false, error: null, incomplete: false, count: 0 }), 'loading');
  assert.equal(ownFarmsNotice({ loaded: true, error: 'x', incomplete: false, count: 0 }), 'error');
  assert.equal(ownFarmsNotice({ loaded: true, error: null, incomplete: true, count: 0 }), 'incomplete');
  assert.equal(ownFarmsNotice({ loaded: true, error: null, incomplete: false, count: 0 }), 'empty');
  assert.equal(ownFarmsNotice({ loaded: true, error: null, incomplete: false, count: 2 }), null);
});

test('a farm chosen on the map keeps its name and main field after the 3D view closes', () => {
  const target = fromExample(getFarmMap().farmById['AQ-MM-0049']);
  const main = mainField(target)?.id;
  assert(main);
  assert.deepEqual(markFarm(target, true), { kind: 'example', id: 'AQ-MM-0049', contract: undefined, field: main, open: true });
  assert.deepEqual(markFarm(target, false), { ...markFarm(target, true), open: false });
  assert.equal(markFarm(null, false), null);
});

test('a farm without a mapped field is still named, with no invented field', () => {
  const target = fromOwn('farm_a', { farm: { name: 'Plot', location: [16, 95] }, parcels: [{ id: 'F-01' }] } as unknown as Parameters<typeof fromOwn>[1]);
  assert.equal(markFarm(target && { ...target, contract: 'sha-1' }, false)?.field, '');
});

test('while a chosen field is checked or refused the header names that farm, not the default one', () => {
  const inCase = askedPlace({ kind: 'own', id: 'farm_b', contract: 'sha-1', field: 'F-01' });
  const shown = farmPlace({ view: 'workflow', opened: 'farm_default', onMap: null, inCase });
  assert.deepEqual(shown, { kind: 'own', farmId: 'farm_b', label: null, parcelId: null, contract: null });
  assert.equal(askedPlace(null), null);
});
