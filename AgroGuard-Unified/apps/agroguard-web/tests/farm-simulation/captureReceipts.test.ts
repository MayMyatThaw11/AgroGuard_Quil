import assert from 'node:assert/strict';
import test from 'node:test';
import { sendItem } from '../../src/features/farm-simulation/lib/useFieldQueue.ts';
import { settle, type Entry } from '../../src/features/farm-simulation/lib/fieldStore.ts';
import { saveQueue, type QueuedItem } from '../../src/features/farm-simulation/lib/fieldQueue.ts';

const item: QueuedItem = {
  id: 'r-first',
  kind: 'reading',
  queuedAt: '2026-12-01T12:00:00Z',
  body: {
    device_id: 'a',
    observed_at: '2026-12-01T12:00:00Z',
    values: { water_depth_cm: 2, wind_ms: 3 },
    reporter: 'Ann',
  },
};

test('cannot report a saved queue when persistence fails', () => {
  assert.equal(saveQueue([item], null), false);
  assert.equal(
    saveQueue([item], {
      getItem: () => null,
      setItem: () => {
        throw Error('quota');
      },
    }),
    false
  );
});

test('an empty, incomplete or mismatched receipt cannot erase the reading', async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  for (const response of [
    { stored: [], rejected: [] },
    { submission_id: 'r-first', stored: [{ metric: 'water_depth_cm', value: 2 }], rejected: [] },
    {
      submission_id: 'other',
      stored: [
        { metric: 'water_depth_cm', value: 2 },
        { metric: 'wind_ms', value: 3 },
      ],
      rejected: [],
    },
  ]) {
    globalThis.fetch = async () => Response.json(response);
    assert.notEqual((await sendItem(item)).result, 'done');
  }
});

test('a rejected field remains available after a partial receipt', async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async () =>
    Response.json({
      submission_id: item.id,
      device_id: 'a',
      stored: [{ metric: 'water_depth_cm', value: 2 }],
      rejected: [{ field: 'wind_ms', reason: 'invalid' }],
    });
  const outcome = await sendItem(item);
  assert.equal(outcome.result, 'conflict');
  assert.match(outcome.message, /wind_ms/);
  assert.equal(outcome.remaining?.kind, 'reading');
  assert.deepEqual(outcome.remaining.body.values, { wind_ms: 3 });
});

test('late approval receipt cannot clear a later local decision', () => {
  const sent: Entry = {
    scope: 'Ann',
    key: 'decision:one',
    item: {
      id: 'v1',
      queuedAt: item.queuedAt,
      kind: 'decision',
      body: { proposal_id: 'one', decision: 'approved', decided_by: 'Ann' },
    },
  };
  const current: Entry = {
    ...sent,
    item: {
      id: 'v2',
      queuedAt: item.queuedAt,
      kind: 'decision',
      body: { proposal_id: 'one', decision: 'rejected', decided_by: 'Ann' },
    },
  };
  assert.equal(settle(current, sent, { result: 'done' }), current);
  assert.equal(settle(current, current, { result: 'done' }), undefined);
});

test('a stale reading receipt cannot clear a photo or a rejected correction', () => {
  assert.equal(item.kind, 'reading');
  const sent: Entry = { scope: 'Ann', key: item.id, item: { ...item, body: { ...item.body, photo_base64: 'AA==' } } };
  const staged = settle(sent, sent, { result: 'done', photoPending: true });
  assert.equal(staged?.item.kind, 'photo');
  assert.equal(settle(staged, sent, { result: 'done' }), staged);
  const rejected = settle(sent, sent, { result: 'conflict', message: 'review' });
  assert.equal(settle(rejected, sent, { result: 'done' }), rejected);
});

test('a mismatched photo digest does not acknowledge evidence', async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  assert.equal(item.kind, 'reading');
  globalThis.fetch = async () =>
    Response.json({
      submission_id: item.id,
      device_id: 'a',
      photo_pending: false,
      evidence: 'sha256:wrong',
    });
  assert.equal(
    (await sendItem({ ...item, kind: 'photo', body: { ...item.body, photo_base64: 'AA==' } })).result,
    'retry'
  );
});
