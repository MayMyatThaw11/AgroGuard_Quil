import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applied,
  current,
  previewPosition,
  schedule,
  stepUnit,
} from '../../src/features/farm-simulation/lib/fleetReplay.ts';
import type {
  FarmTarget,
  TargetField,
} from '../../src/features/farm-simulation/lib/farmview/farmTarget.ts';

function farm(n: number, size = 0.0001): FarmTarget {
  const fields = Array.from({ length: n }, (_, i): TargetField => {
    const a = 20 + i * size * 2;
    return {
      id: 'P' + i,
      stage: null,
      crop: 'rice',
      ring: [
        [a, 96],
        [a + size, 96],
        [a + size, 96 + size],
        [a, 96 + size],
      ],
    };
  });
  return {
    fields,
    kind: 'example',
    id: 'demo',
    selectedId: 'P0',
    outline: null,
    label: 'demo',
    centre: { lat: 20, lon: 96 },
    bbox: { minLat: 20, minLon: 96, maxLat: 21, maxLon: 97 },
  };
}

test('jobs are unique, surplus drones idle, invalid geometry blocks assignment', () => {
  for (const count of [1, 2, 3, 4]) {
    const units = schedule(farm(5), count, 20, 'all')!;
    assert.equal(units.length, count);
    assert.deepEqual(units.flatMap((u) => u.jobs.map((j) => j.id)).sort(), [
      'P0',
      'P1',
      'P2',
      'P3',
      'P4',
    ]);
  }
  assert.equal(schedule(farm(2), 4, 8, 'one')!.filter(current).length, 1);
  assert.equal(schedule(farm(2), 5, 8, 'all'), null);
  assert.equal(schedule(farm(1, 0), 1, 8, 'one'), null);
  const dup = farm(2);
  dup.fields[1].id = 'P0';
  assert.equal(schedule(dup, 2, 20, 'all'), null);
});

test('disconnection, seek and cancellation stop delivery', () => {
  let unit = schedule(farm(1), 1, 8, 'one')![0];
  unit = stepUnit(unit, 'tick');
  assert.ok(applied(unit) > 0);
  unit = stepUnit(unit, 'disconnect');
  assert.equal(current(unit)!.lab.flow, 0);
  assert.equal(stepUnit(unit, 'tick'), unit);
  unit = stepUnit(unit, 'reconnect');
  const lab = current(unit)!.lab;
  assert.equal(lab.running, false);
  previewPosition(lab, 1);
  assert.equal(lab.done, false);
  unit = stepUnit(stepUnit(unit, 'resume'), 'cancel');
  assert.equal(current(unit)!.lab.flow, 0);
  assert.equal(stepUnit(unit, 'resume'), unit);
});

test('queued jobs conserve water across refills and field changes', () => {
  let unit = schedule(farm(2, 0.003), 1, 8, 'all')![0];
  for (let i = 0; i < 40000 && !current(unit)!.lab.done; i++) {
    unit = stepUnit(unit, 'tick');
    if (current(unit)!.lab.tank === 0) {
      assert.equal(current(unit)!.lab.flow, 0);
      unit = stepUnit(stepUnit(unit, 'refill'), 'resume');
    }
  }
  assert.ok(unit.refills > 0);
  assert.ok(unit.jobs.every((j) => j.lab.done));
  assert.ok(Math.abs(8 * (1 + unit.refills) - current(unit)!.lab.tank - applied(unit)) < 1e-8);
});
