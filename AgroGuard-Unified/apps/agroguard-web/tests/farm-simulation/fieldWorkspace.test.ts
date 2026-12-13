import { test } from 'node:test';
import assert from 'node:assert/strict';
import { impact, devices, validReading, parcelReport } from '../../src/features/farm-simulation/lib/farmview/fieldEvidence.ts';
import { makeLab, flightPath, advance, pauseLab } from '../../src/features/farm-simulation/lib/farmview/fieldLab.ts';

test('impact keeps assumptions independent and unknowns distinct from zero', () => {
  assert.deepEqual(impact(0.16, '-5', '10', '300'), { water: -8, harvest: 1.6, sales: 480 });
  assert.deepEqual(impact(1, '', '0', '-5'), { water: null, harvest: 0, sales: null });
  assert.deepEqual(impact(0, '10', '', '30'), { water: null, harvest: null, sales: null });
});
test('uses only declared devices and exact units and checks scope', () => {
  const list = devices({ wind: 'weather' }, { water_depth: 'tube' });
  assert.equal(list[0].metric, 'water_depth_cm');
  assert.equal(list[1].scope, 'farm');
  const sample = {
    device_id: 'tube',
    metric: 'water_depth_cm',
    unit: 'cm',
    observed_at: '2026-01-01T12:00:00Z',
    source: 'manual',
    value: 0,
  };
  const now = Date.parse('2026-01-01T12:10:00Z');
  assert.equal(validReading(sample, list[0], now), 'recent');
  assert.equal(validReading({ ...sample, unit: 'mm' }, list[0], now), 'invalid');
  assert.equal(validReading({ ...sample, observed_at: '2026-01-01' }, list[0], now), 'invalid');
  assert.equal(validReading({ ...sample, device_id: 'weather' }, list[0], now), 'invalid');
  assert.equal(validReading({ ...sample, source: ' ' }, list[0], now), 'invalid');
  const report = { farm_id: 'a', paddies: [{ id: 'p' }, { id: 'q' }] };
  assert.equal(parcelReport(report, 'b', 'p'), undefined);
  assert.equal(parcelReport(report, 'a', 'z'), undefined);
  assert.equal(parcelReport(report, 'a', 'q')?.id, 'q');
});
test('suspending an equipment preview cuts the virtual pump immediately and holds position', () => {
  const lab = makeLab(
    flightPath([
      [0, 0],
      [30, 0],
      [30, 20],
      [0, 20],
    ]),
  );
  lab.running = lab.spray = true;
  advance(lab, 0.2);
  assert.ok(lab.flow > 0);
  const used = lab.used;
  pauseLab(lab);
  assert.equal(lab.flow, 0);
  advance(lab, 20);
  assert.equal(lab.used, used);
  assert.equal(lab.running, false);
});
