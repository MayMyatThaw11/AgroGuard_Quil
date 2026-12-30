import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextStep } from '../../src/features/farm-simulation/lib/nextStep.ts';
import type { CrewTask, LivePaddy } from '../../src/features/farm-simulation/data/ops/types.ts';

const paddy = (id: string, now?: number): LivePaddy => ({ id, device_id: `${id}-tube`, now, missing: [] });
const task = (id: string, extra: Partial<CrewTask> = {}): CrewTask => ({
  id,
  agent: 'water_steward',
  title: id,
  detail: '',
  day_offset: 0,
  date: '2026-12-29',
  priority: 'medium',
  paddy_id: 'F-01',
  asset_id: null,
  actuation: null,
  requires_human_approval: false,
  blocked_reason: null,
  evidence: [],
  schedule: { status: 'scheduled', start: '2026-12-29T09:00', end: '2026-12-29T10:00' },
  ...extra,
});
const now = '2026-12-29T08:00';
const none = new Set<string>();

test('A field without a current reading comes before any planned work', () => {
  const step = nextStep([paddy('F-01', 4), paddy('F-02')], [task('flood')], now, none, true);
  assert.deepEqual(step, { kind: 'measure', paddyId: 'F-02', more: 0 });
});

test('A zero reading is a reading, not a gap', () => {
  assert.deepEqual(nextStep([paddy('F-01', 0)], [], now, none, true), { kind: 'none' });
});

test('A reading saved on this phone is not asked for again', () => {
  const step = nextStep([paddy('F-01'), paddy('F-02')], [], now, new Set(['F-01-tube']), true);
  assert.deepEqual(step, { kind: 'measure', paddyId: 'F-02', more: 0 });
});

test('The earliest allowed job today is next, never one planned for another day', () => {
  const late = task('late', { schedule: { status: 'scheduled', start: '2026-12-29T15:00' } });
  const tomorrow = task('tomorrow', { schedule: { status: 'scheduled', start: '2026-12-30T06:00' } });
  const step = nextStep([paddy('F-01', 4)], [tomorrow, late, task('early')], now, none, true);
  assert.equal(step?.kind === 'job' && step.task.id, 'early');
});

test('A stopped job is shown as stopped, not as work to start', () => {
  const stopped = task('spray', { blocked_reason: 'WIND: 6 m/s', schedule: { status: 'blocked' } });
  const step = nextStep([paddy('F-01', 4)], [stopped], now, none, true);
  assert.equal(step?.kind, 'blocked');
});

test('Without a plan the app does not claim there is nothing to do', () => {
  assert.equal(nextStep([paddy('F-01', 4)], [], undefined, none, false), null);
  assert.equal(nextStep([], [], now, none, true), null);
});

test('A job whose time has passed is questioned, never called finished', () => {
  assert.equal(nextStep([paddy('F-01', 4)], [task('early')], '2026-12-29T11:00', none, true)?.kind, 'passed');
});
