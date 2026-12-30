import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createMarketAccess } from '../../src/features/farm-simulation/lib/farmmap/marketAccess.ts';
import { loadCueCount, loadTodaySignals } from '../../src/features/farm-simulation/lib/farmmap/gatedMarket.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test('pending, on, off and unavailable are separate market states', async () => {
  let settle: (value: { enabled: boolean }) => void = () => undefined;
  const market = createMarketAccess(() => new Promise((resolve) => (settle = resolve)));
  const first = market.refresh();
  assert.equal(market.get(), 'checking');
  settle({ enabled: true });
  await first;
  assert.equal(market.get(), 'on');
  const off = createMarketAccess(async () => ({ enabled: false }));
  await off.refresh();
  assert.equal(off.get(), 'off');
  const broken = createMarketAccess(async () => Promise.reject(new TypeError('offline')));
  await broken.refresh();
  assert.equal(broken.get(), 'unavailable');
});

test('a check that never answers becomes unavailable', async () => {
  const market = createMarketAccess(() => new Promise(() => undefined), 5);
  await market.refresh();
  assert.equal(market.get(), 'unavailable');
});

test('repeated retries share one request and a later check can recover', async () => {
  let calls = 0;
  const market = createMarketAccess(async () => {
    calls += 1;
    if (calls === 1) throw new TypeError('offline');
    return { enabled: true };
  });
  await market.ensure();
  await Promise.all([market.refresh(), market.refresh(), market.ensure()]);
  assert.equal(calls, 2);
  assert.equal(market.get(), 'on');
  await market.ensure();
  assert.equal(calls, 2);
});

test('no gated market request leaves the device unless the market is on', async () => {
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    urls.push(url);
    return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  for (const access of ['checking', 'off', 'unavailable'] as const) {
    assert.deepEqual(await loadTodaySignals(access, 'Maubin', 'rice', null), { advice: [], cues: [] });
    assert.equal(await loadCueCount(access, null), 0);
  }
  assert.deepEqual(urls, []);
  await loadCueCount('on', null);
  await loadTodaySignals('on', 'Maubin', 'rice', null);
  assert.ok(urls.length >= 3);
});
