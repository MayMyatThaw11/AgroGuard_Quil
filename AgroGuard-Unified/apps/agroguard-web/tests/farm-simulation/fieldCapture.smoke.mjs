import assert from 'node:assert/strict';
import { capture, openSurface, assertZoom, rotate, tabTo } from './fieldEvidence.mjs';
import { chromium } from 'playwright-core';

const url = new URL(process.env.AQ_URL || 'http://127.0.0.1:15173/farmsim/');
assert(['localhost', '127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch({ channel: 'chrome' });
async function exercise(surface, lang) {
  const touch = surface === 'P' || surface === 'T';
  const page = await openSurface(browser, surface);
  const activate = async target => {
    if (touch) return target.tap();
    await tabTo(page, target);
    await page.keyboard.press('Enter');
  };
  const turn = async () => { if (surface === 'T') await rotate(page); };
  const screen = async state => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), state + ' overflow');
    await capture(page, [surface, lang, state].join('-'));
  };
  let revision = 1;
  page.setDefaultTimeout(10000);
  const seen = [],
    errors = [],
    plans = [];
  const corrections = [];
  const receipts = new Set();
  let release;
  const pause = new Promise((resolve) => {
    release = resolve;
  });
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.addInitScript(language => {
      localStorage.setItem('agriquill.reporter', 'Ann');
      localStorage.setItem('agriquill.accessCode', 'fixture-a');
      localStorage.setItem('agriquill.lang', language);
    }, lang);
    await page.route('**/*', async (route) => {
      const req = route.request(),
        u = new URL(req.url());
      if (u.origin !== url.origin) return route.abort();
      if (!u.pathname.startsWith('/api/')) return route.continue();
      const ok = (json) => route.fulfill({ json: {
        ...json, ...(/auth\/me$|telemetry\/readings$/.test(u.pathname) ? { assignment_revision: revision } : {}),
      } });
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
        if (!receipts.has(body.submission_id)) seen.push(body.values.water_depth_cm);
        receipts.add(body.submission_id);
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
    if (surface === 'Z') await assertZoom(page);
    const plot = page.getByRole('button', { name: /Plot A/ });
    await activate(plot);
    const form = page.locator('form').filter({ has: page.locator('input[min="-40"]') });
    const input = form.locator('input[min="-40"]');
    const submit = async (value) => {
      if (touch) await input.fill(String(value));
      else {
        await tabTo(page, input);
        await page.keyboard.press('Control+A');
        await page.keyboard.type(String(value));
      }
      await activate(form.locator('button[type=submit]'));
    };
    const reading = () => page.waitForRequest((r) => r.url().endsWith('/telemetry/readings'));
    const first = reading();
    await submit(2);
    const firstId = (await first).postDataJSON().submission_id;
    assert(firstId);
    await page.waitForFunction(() => document.querySelector('input[min="-40"]')?.value === '');
    assert.deepEqual(seen, [2]);
    await form.getByRole('status').waitFor();
    await turn();
    await form.getByRole('status').waitFor();
    await screen('local-save');
    await submit(3);
    await page.waitForFunction(() => document.querySelector('input[min="-40"]')?.value === '');
    const second = reading();
    release();
    const secondId = (await second).postDataJSON().submission_id;
    assert(secondId && firstId !== secondId);
    await page.waitForFunction(() => !/waiting|ပို့ရန်စောင့်နေ/.test(document.body.innerText));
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
    const remove = form.getByRole('button', { name: /Remove photo|ဓာတ်ပုံဖယ်ရန်/ });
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
    await turn();
    assert.equal(await input.inputValue(), '4');
    assert(await remove.isVisible());
    await screen('quota');
    await page.evaluate(() => window.restoreStore());
    await activate(remove);
    await submit(4);
    await page.waitForFunction(() => document.querySelector('input[min="-40"]')?.value === '' && !/waiting|ပို့ရန်စောင့်နေ/.test(document.body.innerText));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await plot.waitFor();
    assert.deepEqual(seen, [2, 3, 4]);
    await page.goto(new URL('?field&farm=farm_b&story', url).href, { waitUntil: 'domcontentloaded' });
    await plot.waitFor();
    assert(plans.every((path) => path.endsWith('/farm_a/plan')));
    assert.equal(await page.locator('nav').count(), 0);
    await activate(plot);
    await form.locator('input[max="60"]').fill('5');
    await submit(7);
    await page.getByText(/test review required/).waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText(/test review required/).waitFor();
    const rejected = page.locator('input[name=wind_ms]');
    assert.equal(await rejected.inputValue(), '5');
    await page.getByText(/Needs correction|ပြင်ရန်လိုသည်/).waitFor();
    await screen('correction');
    if (touch) await rejected.fill('4');
    else {
      await tabTo(page, rejected);
      await page.keyboard.press('Control+A');
      await page.keyboard.type('4');
    }
    await turn();
    assert.equal(await rejected.inputValue(), '4');
    await activate(page.getByRole('button', { name: /Retry corrected fields|ပြင်ဆင်ပြီး ထပ်ပို့ရန်/ }));
    await rejected.waitFor({ state: 'detached' });
    await page.waitForFunction(() => !/waiting|ပို့ရန်စောင့်နေ/.test(document.body.innerText));
    assert.equal(corrections.length, 2);
    assert.deepEqual(corrections[1].values, { wind_ms: 4 });
    assert.notEqual(corrections[0].submission_id, corrections[1].submission_id);
    assert.equal(corrections[1].observed_at, corrections[0].observed_at);
    console.log('Rejected wind survived reload, corrected without resending accepted depth');
    await activate(plot);
    await form.locator('input[max="60"]').fill('5');
    await submit(7);
    await rejected.waitFor();
    revision = 2;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText(/Earlier assignment entries held|ယခင်ချိတ်ဆက်မှုမှ/).waitFor();
    assert.equal(await rejected.count(), 0);
    assert.equal(corrections.length, 3);
    await turn();
    await page.getByText(/Earlier assignment entries held|ယခင်ချိတ်ဆက်မှုမှ/).waitFor();
    await screen('sealed');
    assert.deepEqual(errors, []);
    console.log('Scoped field, retained entry and reload passed');
  } finally {
    release();
    if (errors.length) console.error(errors);
    await page.close();
  }
}

try {
  for (const surface of 'PKTZ') for (const lang of ['en','my']) await exercise(surface, lang);
} finally {
  await browser.close();
}
