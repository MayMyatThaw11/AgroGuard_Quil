import assert from 'node:assert/strict';
import { capture } from './fieldEvidence.mjs';
import { chromium } from 'playwright-core';

const url = process.env.AQ_URL || 'http://127.0.0.1:15174/farmsim/';
assert(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true });
context.setDefaultTimeout(45000);
await context.route(/^https:\/\//, (r) => r.abort());
const errors = [],
  sent = [],
  media = [];
const open = async () => {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', async (response) => {
    const path = new URL(response.url()).pathname;
    if (!response.ok()) return;
    if (path.endsWith('/telemetry/readings')) sent.push(await response.json());
    if (path.endsWith('/readings/photo')) media.push(await response.json());
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return page;
};
const legacyKey = 'agriquill.fieldQueue.v1';
try {
  let page = await open();
  await page.locator('#si-name').fill('Ann');
  await page.locator('#si-code').fill('fixture-a');
  const legacy = ['old-one', 'old-two'].map((id) => ({
    id,
    kind: 'reading',
    queuedAt: '2026-12-01T01:00:00Z',
    body: {
      device_id: 'device-other',
      observed_at: '2026-12-01T01:00:00Z',
      values: { water_depth_cm: 13 },
      reporter: 'Other person',
    },
  }));
  await page.evaluate(
    ({ legacyKey, legacy }) => {
      localStorage.setItem(legacyKey, JSON.stringify(legacy));
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (row, ...args) {
        if (this.name === 'unassigned' && row.item.id === 'old-two')
          throw new DOMException('Full', 'QuotaExceededError');
        return original.call(this, row, ...args);
      };
    },
    { legacyKey, legacy }
  );
  await page.locator('.si-submit').click();
  await page.getByText(/could not be archived/).waitFor();
  const ids = (store) =>
    page.evaluate(
      (store) =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('agriquill.fieldQueue.v2');
          req.onsuccess = () => {
            const read = req.result.transaction(store).objectStore(store).getAll();
            read.onsuccess = () => {
              req.result.close();
              resolve(read.result.map((r) => r.item.id).sort());
            };
            read.onerror = () => reject(read.error);
          };
        }),
      store
    );
  assert.deepEqual(await ids('unassigned'), []);
  assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), legacyKey), legacy);
  for (let i = 0; i < 2; i++) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText(/ownership check/).waitFor();
    assert.deepEqual(await ids('unassigned'), ['old-one', 'old-two']);
    assert(!/Other person|device-other/.test(await page.locator('body').innerText()));
  }
  console.log('Interrupted archive rolled back, two source IDs recovered once and isolated after two restarts');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const image = { name: 'fixture.png', mimeType: 'image/png', buffer: await page.locator('header').screenshot() };
  await context.setOffline(true);
  for (let batch = 0; batch < 3; batch++) {
    const form = page.locator('form').filter({ has: page.locator('input[min="-40"]') });
    if (!(await form.isVisible())) {
      await page.getByRole('button', { name: /F-01/ }).click();
    }
    for (let i = 0; i < 30; i++) {
      const input = form.locator('input[min="-40"]');
      await input.fill(String(i - 10));
      if (i % 3 === 0) await form.locator('input[type=file]').setInputFiles(image);
      await form.locator('button[type=submit]').click();
      await page.waitForFunction(() => document.querySelector('input[min="-40"]')?.value === '');
    }
    assert.equal((await ids('entries')).length, (batch + 1) * 30);
    await page.close();
    page = await open();
    await page.getByText(new RegExp((batch + 1) * 30 + ' waiting')).waitFor();
  }
  const saved = await ids('entries');
  assert.equal(new Set(saved).size, 90);
  assert.equal(sent.length, 0);
  await page.getByText(/Access last verified/).waitFor();
  await capture(page, 'offline-90');
  await page.evaluate(() => {
    const now = Date.now();
    Date.now = () => now + 72 * 3600000;
    window.dispatchEvent(new Event('pageshow'));
  });
  await page.getByText(/Offline access expired/).waitFor();
  await capture(page, 'offline-expired');
  assert.equal(await page.getByRole('button', { name: /F-01/ }).count(), 0);
  assert.deepEqual(await ids('entries'), saved);
  await page.evaluate(() => {
    const key = 'agriquill.fieldSession.v1';
    const value = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...value, at: value.at - 72 * 3600000 }));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText(/Offline access expired/).waitFor();
  assert.deepEqual(await ids('entries'), saved);
  const start = Date.now();
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Retry' }).click();
  await page.getByRole('button', { name: /F-01/ }).waitFor();
  await page.getByText(/waiting/).first().waitFor();
  await page.waitForFunction(() => !document.body.innerText.includes('waiting'), null, { timeout: 180000 });
  await page.waitForFunction(() => !document.body.innerText.includes('Photos pending'), null, { timeout: 180000 });
  assert.deepEqual(await ids('entries'), []);
  await capture(page, 'offline-recovered');
  assert.deepEqual(sent.map((r) => r.submission_id).sort(), saved);
  assert.equal(media.length, 30);
  assert.deepEqual(
    media.map((r) => r.submission_id).sort(),
    sent
      .filter((r) => r.photo_pending)
      .map((r) => r.submission_id)
      .sort()
  );
  assert(media.every((r) => r.evidence && !r.photo_pending));
  assert.deepEqual(errors, []);
  console.log(
    '90 records, 30 linked small photos, three offline tab restarts, one simulated phone. Reconnect ms',
    Date.now() - start
  );
} finally {
  await browser.close();
}
