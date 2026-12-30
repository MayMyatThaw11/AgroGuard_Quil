import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { itemKey, type QueuedItem } from '../../src/features/farm-simulation/lib/fieldQueue.ts';
import { sendItem } from '../../src/features/farm-simulation/lib/useFieldQueue.ts';

const item = (id: string, title = 'Pump water into F-01'): QueuedItem => ({
  id,
  kind: 'followup',
  queuedAt: '2026-12-29T01:30:00.000Z',
  body: { title, paddy_id: 'F-01', reason: 'no_fuel', note: '', reported_at: '2026-12-29T01:30:00.000Z' },
});
const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});
const reply = (body: unknown, status = 200) => {
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status });
};
const saved = { farm_id: 'farm_a', title: 'Pump water into F-01', paddy_id: 'F-01', status: 'open' };

test('Tapping twice for the same job keeps one waiting report', () => {
  assert.equal(itemKey(item('a')), itemKey(item('b')));
  assert.notEqual(itemKey(item('a')), itemKey(item('b', 'Repair the bund')));
});

test('A report leaves the phone only when the server names the same job', async () => {
  reply(saved);
  assert.deepEqual(await sendItem(item('a'), 'farm_a'), { result: 'done' });
  reply({ ...saved, farm_id: 'farm_b' });
  assert.equal((await sendItem(item('a'), 'farm_a')).result, 'retry');
});

test('A report solved before its lost reply is resent does not block the queue', async () => {
  reply({ ...saved, status: 'done' });
  assert.deepEqual(await sendItem(item('a'), 'farm_a'), { result: 'done' });
});

test('A server failure keeps the report on the phone', async () => {
  reply({ detail: 'down' }, 503);
  assert.equal((await sendItem(item('a'), 'farm_a')).result, 'retry');
});

test('A report is sent as one JSON content type and a refusal reads as a sentence', async () => {
  let type: string | null = null;
  globalThis.fetch = async (_url, init) => {
    type = new Headers(init?.headers).get('content-type');
    return new Response(JSON.stringify({ detail: [{ msg: 'Field required', loc: ['body'] }] }), { status: 422 });
  };
  const outcome = await sendItem(item('a'), 'farm_a');
  assert.equal(type, 'application/json');
  assert.match(JSON.stringify(outcome), /Field required/);
  assert.doesNotMatch(JSON.stringify(outcome), /loc/);
});
