import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture, openSurface, assertZoom, rotate, tabTo } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['localhost', '127.0.0.1'].includes(base.hostname));
const surface = process.env.AQ_SURFACE;
const lang = process.env.AQ_LANGUAGE;
const touch = surface === 'P' || surface === 'T';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await openSurface(browser, surface);
page.setDefaultTimeout(18000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.route(/^https:\/\//, route => route.abort());
await page.addInitScript(language => localStorage.setItem('agriquill.lang', language), lang);
const plot = page.getByRole('button', { name: /F-01/ });
const reading = page.locator('input[min="-40"]');
const name = state => [surface, lang, 'restore', state].join('-');
const crop = lang === 'my' ? 'လယ်စပါး' : 'Lowland rice';
const focus = target => tabTo(page, target);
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
  assert.equal(await page.locator('main h1 + p').innerText(), 'farm_a');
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
  if (surface === 'Z') await assertZoom(page);
  await login('Ann', 'a');
  await activate(plot);
  await reading.waitFor();
  if (surface === 'T') {
    await reading.fill('8');
    await rotate(page);
    assert.equal(await reading.inputValue(), '8');
    assert(await reading.evaluate(el => document.activeElement === el));
    await reading.fill('');
  }
  await check('online');
  const words = lang === 'my'
    ? { photo: 'ဓာတ်ပုံထည့်ရန်', added: 'ဓာတ်ပုံထည့်ပြီး', submit: 'ဖတ်ချက် မှတ်ရန်' }
    : { photo: 'Add photo', added: 'Photo added', submit: 'Log reading' };
  const form = page.locator('form').filter({ has: reading });
  const bottoms = await form.locator('input[type=number]').evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().bottom)));
  assert.equal(new Set(bottoms).size, 1, 'depth and wind boxes line up');
  const submit = form.getByRole('button', { name: words.submit });
  assert(await submit.isDisabled());
  assert.equal(await submit.evaluate(el => getComputedStyle(el).opacity), '1', 'inactive button stays readable');
  await reading.fill('5');
  await activate(form.getByRole('button', { name: /−5 cm/ }));
  assert.equal(await reading.inputValue(), '-5');
  await form.getByText(words.photo).waitFor();
  await form.locator('input[type=file]').setInputFiles({ name: 'gauge.png', mimeType: 'image/png', buffer: await page.locator('header').screenshot() });
  await form.getByText(words.added).waitFor();
  await submit.scrollIntoViewIfNeeded();
  await capture(page, name('entry'));
  await form.getByRole('button', { name: lang === 'my' ? 'ဓာတ်ပုံဖယ်ရန်' : 'Remove photo' }).click();
  await reading.fill('');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await check('offline');
  await page.context().setOffline(false);
  await activate(page.getByRole('button', { name: lang === 'en' ? 'Sign out' : 'ထွက်ရန်', exact: true }));
  await login('Ben', 'b');
  assert.equal(await page.locator('main h1 + p').innerText(), 'farm_b');
  assert.equal(await reading.count(), 0);
  assert.deepEqual(errors, []);
  console.log('Same parcel ID on farm_b closed. No page errors.');
} catch (error) {
  await capture(page, name('failure'));
  throw error;
} finally {
  await page.close();
  await browser.close();
}
