import test from 'node:test';
import assert from 'node:assert/strict';
import { createSharedList } from '../../src/features/farm-simulation/lib/contractList.ts';

interface Call {
  signal: AbortSignal;
  answer: (value: string) => void;
  fail: (error: Error) => void;
}

function setup() {
  const calls: Call[] = [];
  const at = { who: 'lee', now: 0 };
  const load = createSharedList(
    (signal) => new Promise<string>((answer, fail) => {
      calls.push({ signal, answer, fail });
      signal.addEventListener('abort', () => fail(signal.reason));
    }),
    () => at.who,
    () => at.now,
  );
  return { calls, at, load };
}

test('the header and the map share one farm list request', async () => {
  const { calls, at, load } = setup();
  const both = [load(new AbortController().signal), load(new AbortController().signal)];
  calls[0].answer('farms');
  assert.deepEqual(await Promise.all(both), ['farms', 'farms']);
  at.now = 4000;
  assert.equal(await load(new AbortController().signal), 'farms');
  assert.equal(calls.length, 1);
  at.now = 5001;
  void load(new AbortController().signal);
  assert.equal(calls.length, 2);
});

test('a retry or a saved farm always asks the server again', async () => {
  const { calls, load } = setup();
  const first = load(new AbortController().signal);
  calls[0].answer('old');
  await first;
  const again = load(new AbortController().signal, true);
  calls[1].answer('new');
  assert.equal(await again, 'new');
  assert.equal(await load(new AbortController().signal), 'new');
});

test('a failed list is never kept', async () => {
  const { calls, load } = setup();
  const first = load(new AbortController().signal);
  calls[0].fail(new Error('down'));
  await assert.rejects(first, /down/);
  void load(new AbortController().signal);
  assert.equal(calls.length, 2);
});

test('leaving one screen keeps the request for the other and leaving both cancels it', async () => {
  const { calls, load } = setup();
  const [header, map] = [new AbortController(), new AbortController()];
  const fromHeader = load(header.signal);
  const fromMap = load(map.signal);
  header.abort();
  await assert.rejects(fromHeader);
  assert.equal(calls[0].signal.aborted, false);
  map.abort();
  await assert.rejects(fromMap);
  assert.equal(calls[0].signal.aborted, true);
  const after = load(new AbortController().signal);
  assert.equal(calls.length, 2);
  calls[1].answer('farms');
  assert.equal(await after, 'farms');
});

test('a list asked for by one account never reaches the next account', async () => {
  const { calls, at, load } = setup();
  const before = load(new AbortController().signal);
  at.who = 'may';
  const next = load(new AbortController().signal);
  assert.equal(calls.length, 2);
  calls[1].answer('may farms');
  calls[0].answer('lee farms');
  await assert.rejects(before, /account changed/i);
  assert.equal(await next, 'may farms');
  assert.equal(await load(new AbortController().signal), 'may farms');
});
