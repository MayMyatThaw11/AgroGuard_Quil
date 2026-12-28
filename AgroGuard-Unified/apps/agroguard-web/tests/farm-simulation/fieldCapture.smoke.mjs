import assert from 'node:assert/strict';
import { capture } from './fieldEvidence.mjs';
import { chromium } from 'playwright-core';

const url = new URL(process.env.AQ_URL || 'http://127.0.0.1:15173/farmsim/');
assert(['localhost', '127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
page.setDefaultTimeout(10000);
const seen = [],
  errors = [],
  plans = [];
const corrections = [];
let release;
const pause = new Promise((resolve) => {
  release = resolve;
});
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.addInitScript(() => {
    localStorage.setItem('agriquill.reporter', 'Ann');
    localStorage.setItem('agriquill.accessCode', 'fixture-a');
    localStorage.setItem('agriquill.lang', 'en');
  });
  await page.route('**/*', async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (u.origin !== url.origin) return route.abort();
    if (!u.pathname.startsWith('/api/')) return route.continue();
    const ok = (json) => route.fulfill({ json });
    if (u.pathname.endsWith('/auth/me'))
      return ok({
        name: 'Ann',
        account: 'code:Ann',
        roles: ['crew'],
        farms: ['farm_a'],
        workspace: 'farmer',
        sign_in_required: true,
      });
    if (u.pathname.endsWith('/proposals')) return ok({ proposals: [] });
    if (u.pathname.endsWith('/capture'))
      return ok({ farm_id: 'farm_a', plots: [{ id: 'Plot A', device_id: 'device-a' }] });
    if (u.pathname.endsWith('/plan')) {
      plans.push(u.pathname);
      return ok({
        farm_id: 'farm_a',
        status: 'OK',
        tasks: [],
        missing: [],
        paddies: [{ id: 'Plot A', device_id: 'device-a', now: 2, missing: [], source: 'MEASURED' }],
      });
    }
    if (u.pathname.endsWith('/telemetry/readings')) {
      const body = req.postDataJSON();
      if ('wind_ms' in body.values) {
        corrections.push(body);
        const partial = 'water_depth_cm' in body.values;
        return ok({
          device_id: body.device_id,
          submission_id: body.submission_id,
          stored: partial ? [{ metric: 'water_depth_cm', value: 7 }] : [{ metric: 'wind_ms', value: 4 }],
          rejected: partial ? [{ field: 'wind_ms', reason: 'test review required' }] : [],
        });
      }
      seen.push(body.values.water_depth_cm);
      if (seen.length === 1) await pause;
      return ok({
        device_id: body.device_id,
        observed_at: body.observed_at,
        submission_id: body.submission_id,
        stored: [{ metric: 'water_depth_cm', value: body.values.water_depth_cm }],
        rejected: [],
      });
    }
    return route.fulfill({ status: 404, json: { detail: 'Unexpected route' } });
  });
  await page.goto(new URL('?field&farm=farm_a', url).href, { waitUntil: 'domcontentloaded' });
  const plot = page.getByRole('button', { name: /Plot A/ });
  await plot.click();
  const form = page.locator('form').filter({ has: page.locator('input[min="-40"]') });
  const input = form.locator('input[min="-40"]');
  const submit = async (value) => {
    await input.fill(String(value));
    await form.locator('button[type=submit]').click();
  };
  const reading = () => page.waitForRequest((r) => r.url().endsWith('/telemetry/readings'));
  const first = reading();
  await submit(2);
  const firstId = (await first).postDataJSON().submission_id;
  assert(firstId);
  await page.waitForFunction(() => document.querySelector('input[min="-40"]')?.value === '');
  assert.deepEqual(seen, [2]);
  await submit(3);
  await page.waitForFunction(() => document.querySelector('input[min="-40"]')?.value === '');
  const second = reading();
  release();
  const secondId = (await second).postDataJSON().submission_id;
  assert(secondId && firstId !== secondId);
  await page.waitForFunction(() => !document.body.innerText.includes('waiting'));
  console.log('Recorded depths after delayed reply', seen, 'submission IDs', firstId, secondId);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, v) {
      if (key.includes('fieldQueue')) throw new DOMException('Full', 'QuotaExceededError');
      original.call(this, key, v);
    };
    const put = IDBObjectStore.prototype.put;
    window.restoreStore = () => {
      IDBObjectStore.prototype.put = put;
      Storage.prototype.setItem = original;
    };
    IDBObjectStore.prototype.put = function (...args) {
      if (this.transaction.db.name.includes('fieldQueue')) throw new DOMException('Full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await form.locator('input[type=file]').setInputFiles({
    name: 'field.png', mimeType: 'image/png', buffer: await page.screenshot()
  });
  const remove = form.getByRole('button', { name: 'Remove photo' });
  await remove.waitFor();
  await submit(4);
  await form.getByRole('alert').waitFor();
  const retained = await input.inputValue();
  console.log('After quota failure, input contains', JSON.stringify(retained));
  assert.deepEqual(seen, [2, 3]);
  assert.equal(retained, '4');
  assert(await remove.isVisible());
  assert.equal(await page.getByText('Try again', { exact: true }).count(), 0);
  assert.equal(await form.getByRole('status').count(), 0);
  await capture(page, 'quota');
  await page.evaluate(() => window.restoreStore());
  await remove.click();
  await submit(4);
  await page.waitForFunction(() => document.querySelector('input[min="-40"]')?.value === '' && !document.body.innerText.includes('waiting'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await plot.waitFor();
  assert.deepEqual(seen, [2, 3, 4]);
  await page.goto(new URL('?field&farm=farm_b&story', url).href, { waitUntil: 'domcontentloaded' });
  await plot.waitFor();
  assert(plans.every((path) => path.endsWith('/farm_a/plan')));
  assert.equal(await page.locator('nav').count(), 0);
  await plot.click();
  await form.locator('input[max="60"]').fill('5');
  await submit(7);
  await page.getByText(/test review required/).waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText(/test review required/).waitFor();
  const rejected = page.locator('input[name=wind_ms]');
  assert.equal(await rejected.inputValue(), '5');
  await page.getByText(/Needs correction/).waitFor();
  await capture(page, 'correction');
  await rejected.fill('4');
  await page.getByRole('button', { name: 'Retry corrected fields' }).click();
  await rejected.waitFor({ state: 'detached' });
  await page.waitForFunction(() => !document.body.innerText.includes('waiting'));
  assert.equal(corrections.length, 2);
  assert.deepEqual(corrections[1].values, { wind_ms: 4 });
  assert.notEqual(corrections[0].submission_id, corrections[1].submission_id);
  assert.equal(corrections[1].observed_at, corrections[0].observed_at);
  console.log('Rejected wind survived reload, corrected without resending accepted depth');
  assert.deepEqual(errors, []);
  console.log('Scoped field, retained entry and reload passed');
} finally {
  release();
  if (errors.length) console.error(errors);
  await browser.close();
}
