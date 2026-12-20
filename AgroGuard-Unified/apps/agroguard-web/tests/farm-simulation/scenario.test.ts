import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveField, exampleRegion } from '../../src/features/farm-simulation/lib/scenario.ts';
import { getFarmMap } from '../../src/features/farm-simulation/lib/farmmap/farmMapData.ts';
import { fromExample } from '../../src/features/farm-simulation/lib/farmview/farmTarget.ts';

test('match only the bookmarked second field of the same mode and revision', () => {
  const target = getFarmMap()
    .farms.map((f) => fromExample(f))
    .find((t) => t.fields.length > 1)!;
  const mark = { kind: target.kind, id: target.id, field: target.fields[1].id };
  assert.equal(resolveField(mark, target)?.parcel_id, mark.field);
  assert.equal(resolveField({ ...mark, field: 'missing' }, target), null);
  assert.equal(resolveField({ ...mark, kind: 'own' }, target), null);
  assert.equal(
    resolveField(
      { ...mark, kind: 'own', contract: 'old' },
      { ...target, kind: 'own', contract: 'new' },
    ),
    null,
  );
});

test('conflicting Hinthada geography and duplicate field ids cannot transfer', () => {
  for (const id of ['AQ-MM-0045', 'AQ-MM-0046', 'AQ-MM-0049']) {
    const target = fromExample(getFarmMap().farmById[id]);
    const mark = { kind: target.kind, id, field: target.fields[0].id };
    assert.equal(resolveField(mark, target)?.region_id, null);
    assert.equal(
      resolveField(mark, { ...target, fields: [target.fields[0], target.fields[0]] }),
      null,
    );
  }
});

test('the backend example registry matches the active map and region cross-check', async () => {
  const { readFile } = await import('node:fs/promises');
  const path = new URL(
    '../../../../backend/agriquill/agriquill/data/examples.json',
    import.meta.url,
  );
  const catalog = Object.fromEntries(
    getFarmMap().farms.map((f) => [
      f.id,
      { region: exampleRegion(f.id), crops: fromExample(f).fields.map((x) => x.crop) },
    ]),
  );
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), catalog);
  assert.equal(exampleRegion('AQ-MM-0001'), 'Ayeyarwady');
  assert.equal(exampleRegion('AQ-MM-0062'), 'Sagaing');
});

test('lowland rice contracts use the same paddy target without inferring a region', () => {
  const target = fromExample(getFarmMap().farmById['AQ-MM-0001']);
  const field = { ...target.fields[0], crop: 'rice_lowland' };
  const owned = { ...target, kind: 'own' as const, contract: 'v1', fields: [field] };
  const row = resolveField({ ...owned, field: field.id }, owned);
  assert.equal(row?.crop_id, 'paddy');
  assert.equal(row?.region_id, null);
});
