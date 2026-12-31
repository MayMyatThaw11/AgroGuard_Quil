import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture, openSurface } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['127.0.0.1', 'localhost'].includes(base.hostname));
const surface = process.env.AQ_SURFACE || 'K';
const my = process.env.AQ_LANGUAGE === 'my';
const say = (en, burmese) => (my ? burmese : en);
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const page = await openSurface(browser, surface);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.setDefaultTimeout(30000);
await page.addInitScript((lang) => localStorage.setItem('agriquill.lang', lang), my ? 'my' : 'en');
if (!process.env.AQ_ONLINE) await page.route(/^https:\/\//, (route) => route.abort());
let mode = 'down';
await page.route('**/rivers/myanmar', async (route) => {
  if (mode === 'down') return route.fulfill({ status: 503, json: { detail: 'down' } });
  const response = await route.fetch();
  const body = await response.json();
  if (mode === 'monsoon') {
    body.missing = [];
    body.stations = body.stations.map((s) => ({ ...s, level: 'low', chance: 0, first_date: null, now_pct: 60 }));
    Object.assign(body.stations.find((s) => s.id === 'pyay'), { level: 'high', chance: 0.7, first_date: '2026-08-03', now_pct: 96 });
    Object.assign(body.stations.find((s) => s.id === 'bago'), { level: 'unknown', chance: null, now_pct: null });
  }
  return route.fulfill({ response, json: body });
});
const shot = async (state) => {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${state} overflow`);
  await page.waitForTimeout(700);
  await capture(page, `${surface}-${my ? 'my' : 'en'}-${state}`);
};
try {
  await page.goto(base.href);
  await page.locator('#si-name').fill('May');
  await page.locator('#si-code').fill('fixture-review');
  await page.locator('.si-submit').click();
  const legend = page.locator('.aq-mm-legend');
  await legend.locator('.aq-mm-scale').waitFor({ timeout: 60000 });
  await legend.getByRole('button', { name: say('Rivers and floods', 'မြစ်နှင့် ရေကြီးမှု') }).click();
  const card = page.locator('.aq-fm-right');
  await card.getByRole('heading', { name: say('Rivers and floods', 'မြစ်များနှင့် ရေကြီးမှု') }).waitFor();
  await card.getByRole('alert').waitFor();
  assert.match(await card.getByRole('alert').innerText(), my ? /မဆိုလိုပါ/ : /does not mean there is no danger/);
  assert.equal(await card.locator('ul.aq-mm-bars').count(), 0, 'a failed forecast listed river towns');
  assert.match(await card.locator('ol.aq-mm-bars li').first().innerText(), my ? /98%/ : /Bogale\s+98%/);

  mode = 'live';
  await card.getByRole('button', { name: say('Try again', 'ပြန်စမ်းရန်') }).click();
  const towns = card.locator('ul.aq-mm-bars li');
  await towns.first().waitFor({ timeout: 60000 });
  assert.equal(await towns.count(), 17);
  console.log('live:', await card.locator('.aq-mm-lead').innerText());
  await shot('forecast');

  await card.getByRole('button', { name: say('August 2015 flood', '၂၀၁၅ ရေကြီးမှု') }).click();
  assert.match(await card.locator('.aq-mm-lead').innerText(), my ? /17 မြို့တွင် 6 မြို့/ : /6 of 17 river towns were over the official danger level/);
  assert.match(await towns.filter({ hasText: say('Pyay', 'ပြည်') }).first().innerText(), my ? /29\.62 မီတာ[\s\S]*0\.62 မီတာ မြင့်/ : /Over danger level[\s\S]*29\.62 m, 0\.62 m over/);
  console.log('check:', await card.getByText(say('Checked against official river readings', 'တရားဝင် မြစ်ရေမှတ်များဖြင့်')).innerText());
  await shot('replay');

  await card.locator('select').selectOption('Ayeyarwady');
  await card.getByRole('heading', { name: say('Rivers and floods, Ayeyarwady Region', 'ဧရာဝတီတိုင်းဒေသကြီး မြစ်များနှင့် ရေကြီးမှု') }).waitFor();
  assert.equal(await towns.count(), 1);
  await page.waitForTimeout(1200);
  await shot('delta');

  mode = 'monsoon';
  await page.reload();
  await legend.locator('.aq-mm-scale').waitFor({ timeout: 60000 });
  await legend.getByRole('button', { name: say('Rivers and floods', 'မြစ်နှင့် ရေကြီးမှု') }).click();
  await towns.first().waitFor();
  assert.match(await card.locator('.aq-mm-lead').innerText(), my ? /မြင့်မား 1 မြို့[\s\S]*1 မြို့အတွက် ခန့်မှန်းချက် မရှိ/ : /high at 1 and needs watching at 0 of 16 river towns\. 1 has no forecast/);
  assert.match(await towns.filter({ hasText: say('Pyay', 'ပြည်') }).first().innerText(), my ? /မြင့်မား/ : /High[\s\S]*As early as 3 Aug\. Flow now is 96% of the watch line/);
  await shot('monsoon');

  if (surface === 'K') {
    await legend.getByRole('button', { name: say('Cropland', 'စိုက်ပျိုးမြေ') }).click();
    assert.equal(await card.getByRole('heading', { name: say('Rivers and floods', 'မြစ်များနှင့် ရေကြီးမှု') }).count(), 0);
    await shot('back-to-cropland');
  }
  assert.deepEqual(errors, []);
} catch (error) {
  await capture(page, `${surface}-failure`);
  throw error;
} finally {
  await browser.close();
}
