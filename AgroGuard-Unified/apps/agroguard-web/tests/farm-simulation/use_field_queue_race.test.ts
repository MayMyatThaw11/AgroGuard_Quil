import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';
import { signIn, signOut } from '../../src/features/farm-simulation/lib/session.ts';
import { sendItem } from '../../src/features/farm-simulation/lib/useFieldQueue.ts';
import type { QueuedItem } from '../../src/features/farm-simulation/lib/fieldQueue.ts';

const realFetch = globalThis.fetch;

function useMemoryStorage() {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    },
  });
}

beforeEach(() => useMemoryStorage());

afterEach(() => {
  globalThis.fetch = realFetch;
  signOut();
});

test('sendItem verifies a 200 reading receipt against the initiating session revision if signOut occurs mid-flight', async () => {
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        name: 'Ann',
        account: 'acct-ann',
        assignment_revision: 1,
        workspace: 'farmer',
        farms: ['farm_a'],
        roles: ['crew'],
        sign_in_required: true,
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )) as typeof fetch;

  await signIn('Ann', 'fixture-a');

  const item: QueuedItem = {
    id: 'q_mid_flush_1',
    kind: 'reading',
    queuedAt: '2026-12-28T08:00:00Z',
    body: {
      device_id: 'farm_a-F-01-tube',
      observed_at: '2026-12-28T08:00:00Z',
      values: { water_depth_cm: 4.5 },
      reporter: 'Ann',
    },
  };

  // Simulate user tapping Sign Out on the same phone while POST /telemetry/readings is in-flight.
  globalThis.fetch = (async () => {
    signOut();
    return new Response(
      JSON.stringify({
        assignment_revision: 1,
        submission_id: item.id,
        device_id: item.body.device_id,
        photo_pending: false,
        stored: [{ metric: 'water_depth_cm', value: 4.5 }],
        rejected: [],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  const outcome = await sendItem(item);
  assert.deepEqual(outcome, { result: 'done' });
});
