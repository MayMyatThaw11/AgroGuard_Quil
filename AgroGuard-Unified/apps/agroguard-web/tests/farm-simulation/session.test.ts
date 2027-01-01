import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';
import { request } from '../../src/features/farm-simulation/lib/api.ts';
import { ApiError } from '../../src/features/farm-simulation/lib/apiError.ts';
import {
  OFFLINE_UNSIGNED,
  STORAGE_BLOCKED,
  WRONG_CODE,
  WRONG_OWNER,
  activeSession,
  currentSession,
  fieldFarmName,
  fieldPlots,
  rememberPlot,
  sameName,
  signIn,
  signOut,
} from '../../src/features/farm-simulation/lib/session.ts';
import { checkSession } from '../../src/features/farm-simulation/lib/sessionGate.ts';

const realFetch = globalThis.fetch;

function useStorage(blocked: boolean) {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (blocked) throw new Error('blocked');
        data.set(k, v);
      },
      removeItem: (k: string) => void data.delete(k),
    },
  });
  return data;
}

function reply(status: number, body: unknown) {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as typeof fetch;
}

beforeEach(() => useStorage(false));

afterEach(() => {
  globalThis.fetch = realFetch;
  signOut();
});

test('names match ignoring case and surrounding spaces', () => {
  assert.equal(sameName('  testuser ', 'TestUser'), true);
  assert.equal(sameName('Ko Ko', 'TestUser'), false);
  assert.equal(sameName('anyone', null), true);
});

test('sign in succeeds when the code belongs to the typed name', async () => {
  reply(200, { name: 'TestUser', roles: ['crew', 'manager'], sign_in_required: true });
  const session = await signIn(' testuser ', 'abc');
  assert.deepEqual(session, { name: 'TestUser', roles: ['crew', 'manager'] });
  assert.deepEqual(activeSession(), session);
});

test('sign in refuses a code that belongs to someone else', async () => {
  reply(200, { name: 'Ko Ko', roles: ['crew'], sign_in_required: true });
  await assert.rejects(signIn('TestUser', 'abc'), { message: WRONG_OWNER });
  assert.equal(activeSession(), null);
});

test('a wrong code says so in plain words; other server errors pass through', async () => {
  reply(401, { detail: 'this action needs the farm write token' });
  await assert.rejects(signIn('TestUser', 'nope'), { message: WRONG_CODE });
  assert.equal(activeSession(), null);
  reply(500, { detail: 'AGRIQUILL_USERS is malformed' });
  await assert.rejects(signIn('TestUser', 'abc'), { message: 'AGRIQUILL_USERS is malformed' });
});

test('open mode needs no sign in, a 401 does, an unreachable API is not a 401', async () => {
  reply(200, { name: null, roles: ['crew', 'manager'], sign_in_required: false });
  assert.deepEqual(await currentSession(), { open: true });
  reply(401, { detail: 'needs token' });
  assert.equal(await currentSession(), null);
  globalThis.fetch = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  await assert.rejects(currentSession(), TypeError);
});

test('a server error is not an unreachable API', async () => {
  reply(500, { detail: 'AGRIQUILL_USERS is malformed' });
  await assert.rejects(currentSession(), (err: unknown) => err instanceof ApiError && err.status === 500);
  reply(404, { detail: 'Not Found' });
  await assert.rejects(currentSession(), (err: unknown) => err instanceof ApiError && err.status === 404);
});

test('sign in fails when the browser will not keep the code', async () => {
  useStorage(true);
  reply(200, { name: 'TestUser', roles: ['crew'], sign_in_required: true });
  await assert.rejects(signIn('TestUser', 'abc'), { message: STORAGE_BLOCKED });
  assert.equal(activeSession(), null);
});

test('sessionGate: TimeoutError resumes stored farmer session, 503 returns error, 401 clears stored session', async () => {
  const storage = useStorage(false);
  reply(200, {
    name: 'Daw Mya',
    account: 'acct-farmer-1',
    assignment_revision: 3,
    workspace: 'farmer',
    farms: ['farm-delta'],
    roles: ['crew'],
    sign_in_required: true,
  });
  await signIn('Daw Mya', 'code-mya');
  fieldPlots('farm-delta', [{ id: 'PD-01', device_id: 'dev-1' }], 'Delta rice farm');
  assert.equal(fieldFarmName('farm-delta'), 'Delta rice farm');
  assert.equal(fieldFarmName('farm-other'), null);

  // TimeoutError falls back to resumeStoredSession() when a farmer session is stored.
  globalThis.fetch = (async () => {
    throw new DOMException('timed out', 'TimeoutError');
  }) as typeof fetch;
  const resumed = await checkSession();
  assert.deepEqual(resumed, {
    name: 'Daw Mya',
    account: 'acct-farmer-1',
    assignment_revision: 3,
    workspace: 'farmer',
    farms: ['farm-delta'],
    roles: [],
  });
  assert.deepEqual(fieldPlots('farm-delta'), [{ id: 'PD-01', device_id: 'dev-1' }]);

  // ApiError(503) returns { error } and preserves the stored session.
  const key = 'agriquill.fieldSession.v1';
  const cache = JSON.parse(storage.get(key)!);
  for (const at of [Date.now() - 72 * 3600000, Date.now() + 3600000, null]) {
    storage.set(key, JSON.stringify({ ...cache, at }));
    assert.deepEqual(await checkSession(), { name: 'Daw Mya', roles: [], offlineExpired: true });
    assert.deepEqual(fieldPlots('farm-delta'), []);
  }
  storage.set(key, JSON.stringify(cache));
  reply(503, { detail: 'upstream maintenance' });
  assert.deepEqual(await checkSession(), { error: 'upstream maintenance' });
  assert.ok(storage.get('agriquill.fieldSession.v1'));

  // ApiError(401) returns null and clears the stored session + saved plots.
  reply(401, { detail: 'token expired' });
  assert.equal(await checkSession(), null);
  assert.equal(activeSession(), null);
  assert.equal(storage.get('agriquill.reporter'), undefined);
  assert.equal(storage.get('agriquill.accessCode'), undefined);
  assert.equal(storage.get('agriquill.fieldSession.v1'), undefined);
  assert.equal(storage.get('agriquill.capturePlots.v1'), undefined);

  // With the stored session cleared, a subsequent TimeoutError cannot resume offline work.
  globalThis.fetch = (async () => {
    throw new DOMException('timed out', 'TimeoutError');
  }) as typeof fetch;
  assert.deepEqual(await checkSession(), { error: OFFLINE_UNSIGNED });
});

test('session: switching accounts and revisions isolates fieldPlots and clears stale assignment state', async () => {
  const storage = useStorage(false);
  const seenAssignments: Array<string | null> = [];
  const captureRequest = async () => {
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      seenAssignments.push(headers.get('x-agriquill-assignment'));
      return new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
    await request('/api/v1/agriquill/health');
  };

  // Account A signs in on farm-1 rev 1 and saves plots.
  reply(200, {
    name: 'U Aung',
    account: 'acct-a',
    assignment_revision: 1,
    workspace: 'farmer',
    farms: ['farm-1'],
    roles: ['crew'],
    sign_in_required: true,
  });
  await signIn('U Aung', 'code-a');
  fieldPlots('farm-1', [{ id: 'PD-A1', device_id: 'tube-a1' }]);
  assert.deepEqual(fieldPlots('farm-1'), [{ id: 'PD-A1', device_id: 'tube-a1' }]);
  assert.deepEqual(fieldPlots('farm-other'), []);
  const plot = { id: 'PD-A1', device_id: 'tube-a1', crop_id: 'rice_lowland' };
  fieldPlots('farm-1', [plot]);
  rememberPlot('farm-1', plot, true);
  assert.equal(fieldPlots('farm-1', [plot])[0].resume, true);
  rememberPlot('farm-1', plot, false);
  assert.equal(fieldPlots('farm-1')[0].resume, undefined);
  for (const change of [{ device_id: 'other' }, { crop_id: 'maize' }, { id: 'other' }]) {
    fieldPlots('farm-1', [plot]);
    rememberPlot('farm-1', plot, true);
    assert.equal(fieldPlots('farm-1', [{ ...plot, ...change }])[0].resume, undefined);
  }
  fieldPlots('farm-1', [plot]);
  rememberPlot('farm-1', plot, true);
  await captureRequest();

  // Sign out clears stale assignment header and stored plot/session state.
  signOut();
  assert.equal(activeSession(), null);
  assert.equal(storage.get('agriquill.capturePlots.v1'), undefined);
  assert.equal(storage.get('agriquill.fieldSession.v1'), undefined);
  await captureRequest();

  // Account B signs in on the same phone and same farm id: sees no plots from Account A.
  reply(200, {
    name: 'Daw Hla',
    account: 'acct-b',
    assignment_revision: 1,
    workspace: 'farmer',
    farms: ['farm-1'],
    roles: ['crew'],
    sign_in_required: true,
  });
  await signIn('Daw Hla', 'code-b');
  assert.deepEqual(fieldPlots('farm-1'), []);
  fieldPlots('farm-1', [{ id: 'PD-B1', device_id: 'tube-b1' }]);
  assert.deepEqual(fieldPlots('farm-1'), [{ id: 'PD-B1', device_id: 'tube-b1' }]);
  await captureRequest();

  // Assignment revision bump for Account B clears stale revision-1 plots and updates header.
  reply(200, {
    name: 'Daw Hla',
    account: 'acct-b',
    assignment_revision: 2,
    workspace: 'farmer',
    farms: ['farm-1'],
    roles: ['crew'],
    sign_in_required: true,
  });
  await currentSession();
  assert.deepEqual(fieldPlots('farm-1'), []);
  await captureRequest();

  assert.deepEqual(seenAssignments, ['acct-a@1', null, 'acct-b@1', 'acct-b@2']);
});

// The farm map runs in a frame inside AgroGuard and shares its storage, so a
// farm-only 401 must leave the AgroGuard login alone.
test('a visitor not yet signed in to the farm map stays signed in to AgroGuard', async () => {
  const data = useStorage(false);
  data.set('agroguard_token', 'agroguard-login');
  reply(401, { detail: 'needs token' });
  assert.equal(await currentSession(), null);
  assert.equal(data.get('agroguard_token'), 'agroguard-login');
  signOut();
  assert.equal(data.has('agroguard_token'), false);
});
