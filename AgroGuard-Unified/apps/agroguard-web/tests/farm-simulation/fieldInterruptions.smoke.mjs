import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture, openSurface, assertZoom, rotate, tabTo } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['localhost', '127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({ channel: 'chrome' });

function queue(page, decision = null) {
  return page.evaluate(decision => new Promise((resolve, reject) => {
    const open = indexedDB.open('agriquill.fieldQueue.v2');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('entries', decision ? 'readwrite' : 'readonly');
      const entries = tx.objectStore('entries');
      if (decision) {
        const { account, farm, revision } = JSON.parse(localStorage.getItem('agriquill.fieldSession.v1'));
        entries.put({
          scope: JSON.stringify([account, farm, revision]), key: 'decision:fixture',
          item: { kind: 'decision', id: decision, queuedAt: new Date().toISOString(),
            body: { proposal_id: 'fixture', decision, decided_by: 'Ann' } },
        });
      }
      const result = entries.getAll();
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        db.close();
        resolve(result.result.map(row => [row.item.kind, row.item.id]));
      };
    };
  }), decision);
}

async function exercise(surface, lang) {
  const touch = ['P', 'T'].includes(surface);
  const page = await openSurface(browser, surface);
  page.setDefaultTimeout(18000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.route(/^https:\/\//, route => route.abort());
  await page.addInitScript(language => {
    localStorage.setItem('agriquill.lang', language);
    localStorage.setItem('agriquill.reporter', 'Ann');
    localStorage.setItem('agriquill.accessCode', 'fixture-a');
  }, lang);
  const shot = async state => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow ' + state);
    await capture(page, [surface, lang, state].join('-'));
  };
  const plot = page.locator('main li').getByRole('button', { name: /F-01/ });
  const depth = page.locator('input[min="-40"]');
  const form = page.locator('form').filter({ has: depth });
  const waiting = page.locator('header [role=status]').filter({ hasText: /waiting|ပို့ရန်စောင့်နေ/ });
  const activate = async target => {
    if (touch) return target.tap();
    await tabTo(page, target);
    await page.keyboard.press('Enter');
  };
  const turn = async () => { if (surface === 'T') await rotate(page); };
  const submit = async value => {
    if (!(await depth.isVisible())) await activate(plot);
    if (touch) await depth.fill(String(value));
    else {
      await tabTo(page, depth);
      await page.keyboard.press('Control+A');
      await page.keyboard.type(String(value));
    }
    await activate(form.locator('button[type=submit]'));
  };
  const reading = '**/telemetry/readings';
  const photo = reading + '/photo';
  let lost, savedPhoto;
  await page.route(reading, async route => {
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    lost = await response.json();
    await route.abort('connectionreset');
  }, { times: 1 });
  await page.goto(base.href, { waitUntil: 'domcontentloaded' });
  await plot.waitFor();
  if (surface === 'Z') await assertZoom(page);
  const failed = page.waitForEvent('requestfailed', r => r.url().endsWith('/telemetry/readings'));
  await submit(6);
  await failed;
  await waiting.waitFor();
  assert.deepEqual(await queue(page), [['reading', lost.submission_id]]);
  await page.getByText(/Confirmation is still pending|လက်ခံရရှိကြောင်း/).waitFor();
  await turn();
  await page.getByText(/Confirmation is still pending|လက်ခံရရှိကြောင်း/).waitFor();
  assert.deepEqual(await queue(page), [['reading', lost.submission_id]]);
  await shot('lost-reading');
  const receipt = page.waitForResponse(r => r.url().endsWith('/telemetry/readings') && r.ok());
  await page.reload({ waitUntil: 'domcontentloaded' });
  const replay = await (await receipt).json();
  assert.deepEqual(replay, lost);
  await waiting.waitFor({ state: 'hidden' });
  await plot.waitFor();
  assert.deepEqual(await queue(page), []);
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route(photo, async route => {
    await held;
    const result = await route.fetch();
    assert.equal(result.status(), 200);
    savedPhoto = await result.json();
    await route.abort('connectionreset');
  }, { times: 1 });
  const first = page.waitForResponse(r => r.url().endsWith('/telemetry/readings'));
  const upload = page.waitForRequest(r => r.url().endsWith('/readings/photo'));
  if (!(await form.isVisible())) await activate(plot);
  const picture = { name: 'test.png', mimeType: 'image/png', buffer: await page.locator('header').screenshot() };
  if (touch) await form.locator('input[type=file]').setInputFiles(picture);
  else {
    await tabTo(page, form.locator('input[type=file]'));
    const chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('Space');
    await (await chooser).setFiles(picture);
  }
  await form.getByRole('button', { name: /Remove photo|ဓာတ်ပုံဖယ်ရန်/ }).waitFor();
  await submit(7);
  const pending = await (await first).json();
  assert(pending.photo_pending);
  const media = await upload;
  assert.equal(media.headers()['x-submission'], pending.submission_id);
  const next = page.waitForResponse(r => r.url().endsWith('/telemetry/readings'));
  await submit(8);
  const later = await (await next).json();
  assert.equal(later.stored[0].value, 8);
  assert.notEqual(later.submission_id, pending.submission_id);
  await page.locator('header [role=status]').filter({hasText:/1 waiting|1 ခု|၁ ခု/}).waitFor();
  assert.deepEqual(await queue(page), [['photo', pending.submission_id]]);
  await turn();
  assert.deepEqual(await queue(page), [['photo', pending.submission_id]]);
  await shot('photo-held');
  const dropped = page.waitForEvent('requestfailed', r => r.url().endsWith('/readings/photo'));
  release();
  await dropped;
  assert.equal(savedPhoto.evidence, media.headers()['x-digest']);
  assert.deepEqual(await queue(page), [['photo', pending.submission_id]]);
  const retry = page.waitForResponse(r => r.url().endsWith('/readings/photo') && r.ok());
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.deepEqual(await (await retry).json(), savedPhoto);
  await waiting.waitFor({ state: 'hidden' });
  await plot.waitFor();
  assert.deepEqual(await queue(page), []);
  await turn();
  await shot('photo-recovered');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await plot.waitFor();
  await page.context().setOffline(true);
  await submit(9);
  await waiting.waitFor();
  const saved = await queue(page);
  assert.equal(saved.length, 1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText(/Access last verified|နောက်ဆုံး အတည်ပြုချိန်/).waitFor();
  await plot.waitFor();
  await turn();
  await plot.waitFor();
  assert.deepEqual(await queue(page), saved);
  await shot('offline');
  await page.evaluate(() => {
    const key = 'agriquill.fieldSession.v1';
    const cache = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...cache, at: cache.at - 72 * 3600000 }));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('FARM-OFFLINE', { exact: true }).waitFor();
  assert.equal(await plot.count(), 0);
  await turn();
  await page.getByText('FARM-OFFLINE', { exact: true }).waitFor();
  assert.deepEqual(await queue(page), saved);
  await shot('locked');
  await page.context().setOffline(false);
  const recovered = page.waitForResponse(r => r.url().endsWith('/telemetry/readings') && r.ok());
  const retryButton = page.getByRole('button', { name: lang === 'en' ? 'Retry' : 'ထပ်စမ်းပါ', exact: true });
  await activate(retryButton);
  const accepted = await (await recovered).json();
  assert.equal(accepted.submission_id, saved[0][1]);
  assert.equal(accepted.stored[0].value, 9);
  await waiting.waitFor({state: 'hidden'});
  await plot.waitFor();
  assert.deepEqual(await queue(page), []);
  if (surface === 'P' && lang === 'en') {
    const attempts = [];
    page.on('request', req => {
      if (req.url().endsWith('/decision')) attempts.push(req.url());
    });
    await queue(page, 'approved');
    const next = page.waitForResponse(r => r.url().endsWith('/telemetry/readings'));
    await submit(10);
    assert.equal((await (await next).json()).stored[0].value, 10);
    await page.getByText(/Manager access is required/).waitFor();
    assert.deepEqual(attempts, []);
    assert.deepEqual(await queue(page), [['decision', 'approved']]);
  }
  assert.deepEqual(errors, []);
  console.log(surface, lang, 'recovered', lost.submission_id, pending.submission_id, later.submission_id);
  await page.close();
}

try {
  for (const surface of 'PKTZ') for (const lang of ['en','my']) await exercise(surface, lang);
} finally {
  await browser.close();
}
