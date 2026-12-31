import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const url = new URL(process.env.AQ_URL);
assert(['localhost', '127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch({ channel: 'chrome' });
const samples = [];
try {
  for (let run = 1; run <= 20; run++) {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setBlockedURLs', { urls: ['https://*'] });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, downloadThroughput: 500000, uploadThroughput: 125000, latency: 120,
    });
    await page.goto(url.href, { waitUntil: 'commit' });
    await page.locator('#si-name').waitFor();
    await page.locator('#si-code').waitFor();
    const signIn = await page.evaluate(() => Math.round(performance.now()));
    await page.locator('#si-name').fill('Ann');
    await page.locator('#si-code').fill('fixture-a');
    await page.evaluate(() => document.addEventListener('submit', () => performance.mark('submitted'), { once: true }));
    const verified = page.waitForResponse(response => response.url().endsWith('/auth/me') && response.ok());
    await page.locator('.si-submit').tap();
    const auth = await (await verified).json();
    assert.deepEqual(auth.farms, ['farm_a']);
    await page.locator('.field-header').getByText('farm_a', { exact: true }).waitFor();
    const plot = page.locator('main li').getByRole('button', { name: /F-01/ });
    await plot.waitFor();
    assert(await plot.isEnabled());
    const field = await page.evaluate(() => Math.round(performance.measure('task', 'submitted').duration));
    await plot.tap();
    await page.locator('input[min="-40"]').waitFor();
    const scripts = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(entry => entry.name.endsWith('.js')).map(entry => new URL(entry.name).pathname));
    assert(!scripts.some(path => /FarmMapView|\/App-|maplibre/.test(path)));
    samples.push({ run, signIn, field });
    await context.close();
  }
  const p75 = key => samples.map(s => s[key]).sort((a, b) => a - b)[14];
  const summary = { browser: browser.version(), signInP75: p75('signIn'), fieldP75: p75('field') };
  console.log(summary);
  if (process.env.AQ_EVIDENCE) await writeFile(join(process.env.AQ_EVIDENCE, 'startup.json'),
    JSON.stringify({ ...summary, samples }, null, 2) + '\n');
  assert(summary.signInP75 <= 2500 && summary.fieldP75 <= 2000, 'Lab budget exceeded');
} finally {
  await browser.close();
}
