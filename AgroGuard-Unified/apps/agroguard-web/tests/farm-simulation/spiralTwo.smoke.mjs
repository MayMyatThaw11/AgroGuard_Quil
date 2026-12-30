import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['localhost', '127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const DRAFT = 'agriquill.comparisonDrafts';
const errors = [];

async function open(prepare) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https:\/\//, route => route.abort());
  await prepare?.(page);
  await page.goto(base.href, { waitUntil: 'domcontentloaded' });
  await page.locator('#si-name').fill('Lee');
  await page.locator('#si-code').fill('fixture-ops');
  await page.locator('.si-submit').click();
  return page;
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const nav = (page, name) => page.locator('button[aria-label="' + name + '"]').click();
const signOut = async page => {
  await button(page, 'Sign out').first().click();
  await page.locator('#si-name').waitFor();
};

async function market() {
  let answer = { status: 200, json: { enabled: false } };
  const calls = [];
  const page = await open(async p => {
    p.on('request', req => calls.push(new URL(req.url()).pathname));
    await p.route('**/market/enabled', route => route.fulfill(answer));
  });
  const farm = async () => {
    await page.locator('.aq-fm-map canvas.maplibregl-canvas').waitFor();
    await page.locator('.aq-fm-boot').waitFor({ state: 'hidden', timeout: 45000 });
    await page.locator('.aq-fm-search input').fill('AQ-MM-0049');
    await page.locator('.aq-fm-results [role=option]').first().click();
    await button(page, 'Back to map').click();
    await page.locator('.aq-fm-right .aq-reopen').click();
  };
  const note = state => page.locator('[data-market-access="' + state + '"]').first();
  await farm();
  await note('off').waitFor();
  await capture(page, 'market-off');
  assert.deepEqual(calls.filter(path => /\/market\/(?!enabled|benchmarks)/.test(path)), []);
  answer = { status: 503, json: { detail: 'Synthetic outage' } };
  await page.reload({ waitUntil: 'domcontentloaded' });
  await farm();
  await note('unavailable').waitFor();
  await capture(page, 'market-unavailable');
  answer = { status: 200, json: { enabled: true } };
  await note('unavailable').getByRole('button', { name: 'Check again' }).click();
  await page.locator('[data-market-access]').first().waitFor({ state: 'detached' });
  await capture(page, 'market-on');
  await signOut(page);
  await page.close();
}

async function brokenMap() {
  const page = await open(p => p.route(/FarmMapView-[^/]*\.js/, route => route.abort()));
  const failed = page.locator('[data-view-failed]');
  await failed.waitFor();
  await failed.getByRole('button', { name: /\(farm_a\)/ }).waitFor();
  await failed.getByRole('button', { name: /\(farm_b\)/ }).waitFor();
  await capture(page, 'map-chunk-blocked');
  await signOut(page);
  await page.close();
}

async function draft() {
  const page = await open();
  const yieldBox = page.locator('.aq-hybrid:visible').getByLabel('Aggregate paddy');
  await nav(page, 'Agents');
  await button(page, 'Try Maubin paddy').click();
  await nav(page, 'Workflows');
  await yieldBox.fill('4.1');
  await page.getByText('Draft saved on this device only.').first().waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await nav(page, 'Agents');
  await page.locator('[data-draft-offer]').waitFor();
  await capture(page, 'draft-offer');
  await button(page, 'Open and review').click();
  await page.locator('[data-draft-offer]').waitFor({ state: 'detached' });
  await nav(page, 'Workflows');
  await page.locator('[data-draft-status="same"]:visible').waitFor();
  await capture(page, 'draft-review');
  await page.locator('[data-draft-status]:visible').getByRole('button', { name: 'Restore draft' }).click();
  assert.equal(await yieldBox.inputValue(), '4.1');
  assert(await page.evaluate(key => localStorage.getItem(key), DRAFT));
  await signOut(page);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), DRAFT), null);
  await page.close();
}

try {
  for (const step of [market, brokenMap, draft]) {
    try {
      await step();
      console.log(step.name, 'passed');
    } catch (error) {
      for (const page of browser.contexts().flatMap(c => c.pages())) await capture(page, step.name + '-failure');
      throw error;
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
