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

test('transfer duration is optional, finite and bounded', () => {
  assert.equal(schedule(farm(2), 1, 8, 'all')![0].transferSeconds, null);
  for (const seconds of [-1, NaN, Infinity, 3601]) {
    assert.equal(schedule(farm(2), 1, 8, 'all', seconds), null);
  }
  for (const seconds of [0, 0.025, 3600]) {
    assert.equal(schedule(farm(2), 1, 8, 'all', seconds)![0].transferSeconds, seconds);
  }
});

test('each queued move adds one transfer, preserves water and obeys stop controls', () => {
  let unit = schedule(farm(3), 1, 8, 'all', 0.125)![0];
  assert.equal(unit.transferRemaining, 0);
  for (let assignment = 1; assignment <= 2; assignment++) {
    for (let i = 0; i < 10000 && unit.index < assignment; i++) unit = stepUnit(unit, 'tick');
    assert.equal(unit.index, assignment);
    assert.equal(unit.transferRemaining, 0.125);
    const water = applied(unit);
    const tank = current(unit)!.lab.tank;
    const original = unit;
    unit = stepUnit(unit, 'tick');
    assert.equal(original.transferRemaining, 0.125);
    assert.equal(current(unit)!.lab.flow, 0);
    assert.equal(current(unit)!.lab.distance, 0);
    for (const command of ['pause', 'disconnect', 'cancel'] as const) {
      const stopped = stepUnit(unit, command);
      assert.equal(stepUnit(stopped, 'tick'), stopped);
    }
    const reconnected = stepUnit(stepUnit(unit, 'disconnect'), 'reconnect');
    assert.equal(stepUnit(reconnected, 'tick'), reconnected);
    unit = stepUnit(stepUnit(unit, 'tick'), 'tick');
    assert.equal(unit.transferRemaining, 0);
    assert.ok(Math.abs(unit.travelElapsed - assignment * 0.125) < 1e-9);
    assert.equal(applied(unit), water);
    assert.equal(current(unit)!.lab.tank, tank);
  }
  for (let i = 0; i < 10000 && !current(unit)!.lab.done; i++) unit = stepUnit(unit, 'tick');
  assert.ok(current(unit)!.lab.done);
  assert.equal(unit.transferRemaining, 0);
  assert.ok(Math.abs(unit.travelElapsed - 0.25) < 1e-9);
  assert.ok(Math.abs(8 - current(unit)!.lab.tank - applied(unit)) < 1e-8);
});

test('surplus and single-job units never add transfer time', () => {
  for (const duration of [null, 0, 10]) {
    let units = schedule(farm(2), 3, 8, 'all', duration)!;
    for (let i = 0; i < 10000 && units.some((u) => current(u) && !current(u)!.lab.done); i++) {
      units = units.map((u) => stepUnit(u, 'tick'));
    }
    assert.ok(units.every((u) => u.travelElapsed === 0 && u.transferRemaining === 0));
    assert.ok(units.filter(current).every((u) => current(u)!.lab.done));
  }
});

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
  let unit = schedule(farm(2, 0.003), 1, 8, 'all', 2.5)![0];
  for (let i = 0; i < 40000 && !current(unit)!.lab.done; i++) {
    unit = stepUnit(unit, 'tick');
    if (current(unit)!.lab.tank === 0) {
      assert.equal(current(unit)!.lab.flow, 0);
      unit = stepUnit(stepUnit(unit, 'refill'), 'resume');
    }
  }
  assert.ok(unit.refills > 0);
  assert.ok(unit.jobs.every((j) => j.lab.done));
  assert.ok(Math.abs(unit.travelElapsed - 2.5) < 1e-8);
  assert.ok(Math.abs(8 * (1 + unit.refills) - current(unit)!.lab.tank - applied(unit)) < 1e-8);
});
