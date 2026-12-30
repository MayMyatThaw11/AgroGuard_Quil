import test from 'node:test';
import assert from 'node:assert/strict';
import { farmPlace, fieldFeature, type FarmPlace } from '../../src/features/farm-simulation/lib/farmIdentity.ts';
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
