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
let blocked = true;
await page.route(/mm-townships/, (route) => (blocked ? route.abort() : route.continue()));
const shot = async (state) => {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${state} overflow`);
  await capture(page, `${surface}-${my ? 'my' : 'en'}-${state}`);
};
const zoom = async () => Number((await page.locator('.aq-fm-status').innerText()).match(/z\s*([\d.]+)/)?.[1]);
try {
  await page.goto(base.href);
  await page.locator('#si-name').fill('May');
  await page.locator('#si-code').fill('fixture-review');
  await page.locator('.si-submit').click();
  const legend = page.locator('.aq-mm-legend');
  await legend.locator('select').waitFor({ timeout: 60000 });
  assert.equal(await legend.locator('option').count(), 16);
  assert.match(await legend.innerText(), /ESA WorldCover 2021/);
  await legend.getByRole('alert').waitFor();
  assert.equal(await legend.locator('.aq-mm-scale').count(), 0, 'the legend described shading that never loaded');

  await legend.locator('select').selectOption('Magway');
  const card = page.locator('.aq-fm-right');
  await card.getByRole('heading', { name: say('Magway Region', 'မကွေးတိုင်းဒေသကြီး') }).waitFor();
  const crops = card.locator('.aq-mm-bars').first().locator('li');
  assert.match(await crops.first().innerText(), my ? /နှမ်း\s+13\.5 သိန်း ဧက/ : /Sesame\s+1\.35 million acres/);
  await card.getByRole('alert').waitFor();
  assert.equal(await card.locator('.aq-mm-bars').count(), 1, 'a failed download showed township figures');
  await shot('township-failed');

  blocked = false;
  await card.getByRole('button', { name: say('Try again', 'ပြန်စမ်းရန်') }).click();
  const towns = card.locator('.aq-mm-bars').nth(1).locator('li');
  await towns.first().waitFor();
  assert.equal(await towns.count(), 5);
  assert.match(await towns.first().innerText(), my ? /မြေ၏ 56\.1%/ : /Natmauk[\s\S]*56\.1% of its land/);
  assert(await zoom() > 5, 'choosing a region did not move the map to it');
  await shot('region');

  if (surface === 'K') {
    await legend.getByRole('button', { name: say('ASEAN', 'အာဆီယံ') }).click();
    await page.waitForTimeout(1500);
    assert(await zoom() < 3.9);
    assert.equal(await card.getByRole('heading', { name: say('Magway Region', 'မကွေးတိုင်းဒေသကြီး') }).count(), 0);
    await shot('asean');
    await legend.getByRole('button', { name: say('Myanmar', 'မြန်မာ') }).click();
    await legend.locator('select').waitFor();
    await legend.locator('.aq-mm-scale').waitFor();
    await page.waitForTimeout(1500);
    await shot('myanmar');
  }
  assert.deepEqual(errors, []);
} catch (error) {
  await capture(page, `${surface}-failure`);
  throw error;
} finally {
  await browser.close();
}
