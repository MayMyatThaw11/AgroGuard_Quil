import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['localhost', '127.0.0.1'].includes(base.hostname));
const surface = process.env.AQ_SURFACE;
const lang = process.env.AQ_LANGUAGE;
const [width, height] = { P: [360, 800], T: [768, 1024], K: [1440, 900], Z: [640, 400] }[surface];
const touch = surface === 'P' || surface === 'T';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({
  viewport: { width, height }, hasTouch: touch, deviceScaleFactor: surface === 'Z' ? 2 : 1,
});
page.setDefaultTimeout(18000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.route(/^https:\/\//, route => route.abort());
await page.addInitScript(language => localStorage.setItem('agriquill.lang', language), lang);
const plot = page.getByRole('button', { name: /F-01/ });
const reading = page.locator('input[min="-40"]');
const name = state => [surface, lang, 'restore', state].join('-');
const crop = lang === 'my' ? 'လယ်စပါး' : 'Lowland rice';
async function focus(target) {
  await target.waitFor();
  for (let n = 0; n < 40 && !(await target.evaluate(el => el === document.activeElement)); n++)
    await page.keyboard.press('Tab');
  assert(await target.evaluate(el => el.matches(':focus-visible')));
}
async function activate(target) {
  if (touch) return target.tap();
  await focus(target);
  await page.keyboard.press('Enter');
}
async function login(user, code) {
  for (const [id, text] of [['#si-name', user], ['#si-code', 'fixture-' + code]]) {
    if (touch) await page.locator(id).fill(text);
    else {
      await focus(page.locator(id));
      await page.keyboard.type(text);
    }
  }
  await activate(page.locator('.si-submit'));
  await plot.getByText(crop).waitFor();
  assert.equal(await plot.getAttribute('aria-expanded'), 'false');
}
async function check(state) {
  const start = Date.now();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await reading.waitFor();
  assert.equal(await page.locator('main h1').innerText(), 'farm_a');
  assert.equal(await plot.getAttribute('aria-expanded'), 'true');
  await plot.getByText(crop).waitFor();
  assert.equal(await reading.inputValue(), '');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (!touch) await focus(reading);
  await reading.scrollIntoViewIfNeeded();
  console.log(JSON.stringify({ state, surface, lang, elapsedMs: Date.now() - start, crop, parcel: 'F-01' }));
  await capture(page, name(state));
}
try {
  await page.goto(base.href);
  await login('Ann', 'a');
  await activate(plot);
  await reading.waitFor();
  if (surface === 'T') {
    await reading.fill('8');
    await page.setViewportSize({ width: height, height: width });
    assert.equal(await reading.inputValue(), '8');
    assert(await reading.evaluate(el => document.activeElement === el));
    await reading.fill('');
  }
  await check('online');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await check('offline');
  await page.context().setOffline(false);
  await activate(page.getByRole('button', { name: lang === 'en' ? 'Sign out' : 'ထွက်ရန်', exact: true }));
  await login('Ben', 'b');
  assert.equal(await page.locator('main h1').innerText(), 'farm_b');
  assert.equal(await reading.count(), 0);
  assert.deepEqual(errors, []);
  console.log('Same parcel ID on farm_b closed. No page errors.');
} catch (error) {
  await capture(page, name('failure'));
  throw error;
} finally {
  await browser.close();
}
