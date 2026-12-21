import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  followUpComparison,
  initialReplay,
  ready,
  replay,
  type Rehearsal,
} from '../../src/features/farm-simulation/lib/waterReplay.ts';

const inspected = replay(initialReplay, { type: 'inspect' });
const restored = replay(inspected, { type: 'restore' });
const acknowledged = replay(restored, { type: 'ack' });
const started = replay(acknowledged, { type: 'start' });
const branch = { p50: [0], days_below_floor: 0 };
const result: Rehearsal = {
  next_day_forecasts: {
    hold: { date: '2026-10-16', sequence: 2, p50_cm: -17, source: 'replay-preset-v1' },
    act: { date: '2026-10-16', sequence: 2, p50_cm: -1, source: 'replay-preset-v1' },
  },
  revision: started.revision,
  simulated: true,
  actuated: false,
  water_m3: 100,
  model_version: 'test',
  branches: { hold: branch, act: branch, dry: branch },
};
const calculated = replay(started, { type: 'result', result });

test('inspection requires a new reading and explicit acknowledgement', () => {
  assert.equal(replay(initialReplay, { type: 'restore' }), initialReplay);
  for (const state of [initialReplay, inspected, restored, started])
    assert.equal(ready(state), false);
  assert.equal(ready(acknowledged), true);
  assert.equal(replay(acknowledged, { type: 'decide', decision: 'hold' }).decision, null);
});

test('sensor faults invalidate pending work and prevent stale approval', () => {
  for (const fault of [
    'disconnected',
    'stale',
    'missing',
    'duplicate',
    'future',
    'uncalibrated',
  ] as const) {
    const blocked = replay(started, { type: 'fault', fault });
    assert.equal(replay(blocked, { type: 'result', result }), blocked);
    assert.equal(ready(blocked), false);
    assert.equal(blocked.reading, null);
  }
  const edited = replay(calculated, { type: 'edit', key: 'area', value: '2' });
  assert.equal(replay(edited, { type: 'decide', decision: 'act' }).decision, null);
  const retry = replay(edited, { type: 'start' });
  assert.equal(
    replay(retry, { type: 'fail', denied: true, revision: retry.revision }).result,
    null,
  );
  assert.equal(
    replay(retry, { type: 'fail', denied: false, revision: retry.revision }).result,
    result,
  );
});

test('follow up is separate and the decision cannot be overwritten', () => {
  const decided = replay(calculated, { type: 'decide', decision: 'act' });
  assert.equal(decided.followUp, false);
  assert.equal(replay(decided, { type: 'decide', decision: 'hold' }).decision, 'act');
  assert.equal(replay(decided, { type: 'advance' }).followUp, true);
  assert.equal(replay(decided, { type: 'reset' }).result, null);
});

test('follow-up pairs the frozen choice forecast and waits for advance', () => {
  for (const decision of ['hold', 'act'] as const) {
    const decided = replay(calculated, { type: 'decide', decision });
    assert.equal(followUpComparison(decided), null);
    const advanced = replay(decided, { type: 'advance' });
    assert.equal(followUpComparison(advanced)?.difference_cm, decision === 'hold' ? 3 : -13);
    assert.equal(followUpComparison(advanced)?.sequence, 2);
    assert.equal(followUpComparison(replay(advanced, { type: 'reset' })), null);
    assert.equal(
      followUpComparison({
        ...advanced,
        recordedForecast: { ...advanced.recordedForecast!, date: '2026-10-17' },
      }),
      null,
    );
    assert.equal(
      followUpComparison({
        ...advanced,
        recordedForecast: { ...advanced.recordedForecast!, sequence: 3 },
      }),
      null,
    );
  }
});
