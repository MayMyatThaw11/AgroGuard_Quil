import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { cpus, totalmem } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const url = new URL(process.env.AQ_URL);
assert(['localhost', '127.0.0.1'].includes(url.hostname));
const CPU_SLOWDOWN = 4;
const NETWORK = { offline: false, downloadThroughput: 500000, uploadThroughput: 125000, latency: 120 };
const LIMIT_MS = 45000;
const ROLES = {
  farmer: { name: 'Ann', code: 'fixture-a', samples: 8, entered: 'main h1', control: 'main li button', forbidden: /FarmMapView|\/App-|maplibre/ },
  buyer: { name: 'Bao', code: 'fixture-buyer', samples: 5, entered: '.aq-proc h1', control: 'select[name=division]', forbidden: /FarmMapView|\/App-|maplibre/ },
  operations: { name: 'Lee', code: 'fixture-ops', samples: 3, entered: '.aq-rail', control: '.aq-fm-search input' },
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const build = createHash('sha256').update(await (await fetch(new URL('sw.js', url))).text()).digest('hex');
const samples = [];

async function prepare(page) {
  const cdp = await page.context().newCDPSession(page);
  const traffic = { bytes: 0, requests: 0, scripts: [], sizes: [] };
  const paths = new Map();
  cdp.on('Network.responseReceived', ({ requestId, response, type }) => {
    paths.set(requestId, response.url.startsWith('http') ? new URL(response.url).pathname : 'inline');
    traffic.requests += 1;
    if (type === 'Script') traffic.scripts.push(new URL(response.url).pathname);
  });
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    traffic.bytes += encodedDataLength;
    traffic.sizes.push([paths.get(requestId), encodedDataLength]);
  });
  await cdp.send('Network.enable');
  await cdp.send('Network.setBlockedURLs', { urls: ['https://*'] });
  await cdp.send('Network.emulateNetworkConditions', NETWORK);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
  return traffic;
}

async function sample(page, traffic, role, kind, fault) {
  const { name, code, entered, control, forbidden } = ROLES[role];
  const row = { role, kind, fault: fault ?? null, ok: false };
  const since = () => page.evaluate(() => Math.round(performance.now()));
  traffic.bytes = traffic.requests = 0;
  traffic.scripts = [];
  traffic.sizes = [];
  let writes = 0;
  const dropSession = () => page.route('**/auth/me', route => route.abort('connectionreset'), { times: 1 });
  if (fault === 'session' && kind === 'warm') await dropSession();
  if (fault === 'write') await page.route('**/telemetry/readings', route => { writes += 1; return route.abort('connectionreset'); }, { times: 1 });
  try {
    if (kind === 'cold') {
      await page.goto(url.href, { waitUntil: 'commit' });
      await page.locator('#si-name').waitFor({ timeout: LIMIT_MS });
      row.signInFormMs = await since();
      await page.locator('#si-name').fill(name);
      await page.locator('#si-code').fill(code);
      if (fault === 'session') await dropSession();
      await page.evaluate(() => performance.mark('sent'));
      await page.locator('.si-submit').click();
      if (fault === 'session') {
        await page.locator('[role=alert]').first().waitFor({ timeout: LIMIT_MS });
        row.failureShownMs = await since();
        await page.evaluate(() => performance.mark('sent'));
        await page.locator('.si-submit').click();
      }
    } else {
      await page.reload({ waitUntil: 'commit' });
      await page.evaluate(() => performance.mark('sent', { startTime: 0 }));
      if (fault === 'session') {
        await page.getByRole('button', { name: 'Retry' }).waitFor({ timeout: LIMIT_MS });
        row.failureShownMs = await since();
        await page.evaluate(() => performance.mark('sent'));
        await page.getByRole('button', { name: 'Retry' }).click();
      }
    }
    const sent = () => page.evaluate(() => Math.round(performance.now() - performance.getEntriesByName('sent').at(-1).startTime));
    await page.locator(entered).first().waitFor({ timeout: LIMIT_MS });
    row.entitledMs = await sent();
    const first = page.locator(control).first();
    await first.waitFor({ timeout: LIMIT_MS });
    assert(await first.isEnabled());
    row.usefulControlMs = await sent();
    Object.assign(row, await page.evaluate(() => {
      const [nav] = performance.getEntriesByType('navigation');
      const me = performance.getEntriesByType('resource').filter(entry => entry.name.endsWith('/auth/me')).at(-1);
      const mark = performance.getEntriesByName('sent').at(-1).startTime;
      return {
        documentMs: Math.round(nav.responseEnd), readyMs: Math.round(nav.domContentLoadedEventEnd),
        sessionMs: me ? Math.round(me.responseEnd - mark) : null,
      };
    }));
    row.transferredBytes = traffic.bytes;
    row.largest = traffic.sizes.toSorted((a, b) => b[1] - a[1]).slice(0, 3);
    row.requests = traffic.requests;
    row.scripts = traffic.scripts.length;
    if (forbidden) assert(!traffic.scripts.some(path => forbidden.test(path)), 'map code reached the ' + role);
    if (role === 'farmer') {
      const plot = page.locator('main li').getByRole('button', { name: /F-01/ });
      const depth = page.locator('input[min="-40"]');
      if (!(await depth.isVisible())) await plot.click();
      const stored = page.waitForResponse(reply => reply.url().endsWith('/telemetry/readings') && reply.ok(), { timeout: LIMIT_MS });
      await depth.fill('6');
      await depth.press('Enter');
      if (fault === 'write') {
        await page.locator('header [role=status]').filter({ hasText: /waiting/ }).waitFor({ timeout: LIMIT_MS });
        row.failureShownMs = await since();
        await page.evaluate(() => dispatchEvent(new Event('online')));
      }
      const reply = await stored;
      assert.equal((await reply.json()).stored.length > 0, true);
      row.firstWriteMs = await sent();
      row.failedWrites = writes;
    }
    row.ok = true;
  } catch (error) {
    row.error = String(error.message ?? error).split('\n')[0];
  }
  samples.push(row);
  console.log(JSON.stringify(row));
}

const spread = (rows, key) => {
  const values = rows.map(row => row[key]).filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) return null;
  const at = share => values[Math.min(values.length - 1, Math.ceil(values.length * share) - 1)];
  return { n: values.length, min: values[0], p50: at(0.5), p75: at(0.75), max: values.at(-1) };
};

try {
  for (const [role, { samples: count }] of Object.entries(ROLES)) {
    const faults = role === 'farmer' ? [null, 'session', 'write'] : [null];
    for (const fault of faults) for (let run = 0; run < (fault ? 2 : count); run++) {
      const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true });
      const page = await context.newPage();
      page.setDefaultTimeout(LIMIT_MS);
      const traffic = await prepare(page);
      await sample(page, traffic, role, 'cold', fault);
      if (role === 'farmer') await page.waitForFunction(() => !!navigator.serviceWorker.controller).catch(() => {});
      await sample(page, traffic, role, 'warm', fault);
      await context.close();
    }
  }
  const summary = {};
  for (const role of Object.keys(ROLES)) for (const kind of ['cold', 'warm']) for (const fault of [null, 'session', 'write']) {
    const rows = samples.filter(row => row.role === role && row.kind === kind && row.fault === fault);
    if (!rows.length) continue;
    summary[[role, kind, fault].filter(Boolean).join(' ')] = {
      attempts: rows.length, failed: rows.filter(row => !row.ok).length,
      ...Object.fromEntries(['documentMs', 'signInFormMs', 'failureShownMs', 'sessionMs', 'entitledMs', 'usefulControlMs', 'firstWriteMs', 'transferredBytes', 'requests', 'scripts']
        .map(key => [key, spread(rows, key)]).filter(([, value]) => value)),
    };
  }
  const report = {
    label: 'Lab run on a desktop computer with a slowed processor and network. Not a phone and not field data.',
    build, browser: browser.version(),
    device: { computer: cpus()[0].model, memoryGb: Math.round(totalmem() / 2 ** 30), viewport: '375x812 touch', cpuSlowdown: CPU_SLOWDOWN, network: NETWORK },
    clock: 'Cold times after sign-in start at the sign-in press. Warm times start at the reload. After an injected failure they start at the retry.',
    summary, samples,
  };
  console.log(JSON.stringify(summary, null, 1));
  if (process.env.AQ_EVIDENCE) await writeFile(join(process.env.AQ_EVIDENCE, 'startup-trace.json'), JSON.stringify(report, null, 2) + '\n');
  assert.deepEqual(samples.filter(row => !row.ok), []);
  assert(summary['farmer cold'].signInFormMs.p75 <= 3000, 'The first screen misses the three second budget');
} finally {
  await browser.close();
}
