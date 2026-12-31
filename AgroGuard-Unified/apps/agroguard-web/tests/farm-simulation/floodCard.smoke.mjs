import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture, openSurface } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['127.0.0.1', 'localhost'].includes(base.hostname));
const surface = process.env.AQ_SURFACE || 'P';
const my = process.env.AQ_LANGUAGE === 'my';
const say = (en, burmese) => (my ? burmese : en);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await openSurface(browser, surface);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.setDefaultTimeout(30000);
await page.addInitScript((lang) => localStorage.setItem('agriquill.lang', lang), my ? 'my' : 'en');
let mode = 'live';
let status = 0;
const parcel = (action) => ({ id: 'F-01', advice: { action, text: '' }, planting: null });
await page.route('**/contracts/farm_a/risk', async (route) => {
  if (mode === 'down') return route.fulfill({ status: 503, json: { detail: 'down' } });
  if (mode === 'live') {
    const response = await route.fetch();
    status = response.status();
    return route.fulfill({ response });
  }
  return route.fulfill({ json: { farm_id: 'farm_a', level: mode, flood_date: '2027-08-03', missing: [], parcels: [parcel(mode === 'high' ? 'harvest_early' : 'protect')] } });
});
const card = page.locator('.field-flood');
const show = async (next) => {
  mode = next;
  await page.reload();
  await card.waitFor({ timeout: 60000 });
  assert.equal(await card.count(), 1);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${next} overflow`);
  await card.scrollIntoViewIfNeeded();
  await capture(page, `${surface}-${my ? 'my' : 'en'}-flood-${next}`);
  return card.innerText();
};
const aboveWork = async () => (await card.boundingBox()).y < (await page.getByRole('heading', { name: say('Paddies', 'လယ်ကွက်များ') }).boundingBox()).y;
try {
  await page.goto(base.href);
  await page.locator('#si-name').fill('Ann');
  await page.locator('#si-code').fill('fixture-a');
  await page.locator('.si-submit').click();
  await card.waitFor({ timeout: 60000 });
  assert.equal(status, 200, 'a farmer could not read their own farm');
  console.log('live:', (await card.innerText()).replace(/\n/g, ' | '));

  assert.match(await show('high'), my ? /မြင့်မား[\s\S]*F-01[\s\S]*ရိတ်သိမ်း/ : /High flood risk from 3 Aug[\s\S]*Field F-01: plan to harvest before 3 Aug/);
  assert(await aboveWork(), 'a flood warning sat below the work list');
  assert.match(await show('watch'), my ? /ရေနုတ်မြောင်း/ : /The river may rise from 3 Aug[\s\S]*Clear the drains/);
  assert(await aboveWork());
  assert.match(await show('down'), my ? /မဆိုလိုပါ/ : /does not mean there is no danger/);
  assert.equal(await aboveWork(), false, 'a missing outlook pushed the work down');
  assert.deepEqual(errors, []);
} catch (error) {
  await capture(page, `${surface}-failure`);
  throw error;
} finally {
  await browser.close();
}
