import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = new URL('?story&field&farm=farm_b', process.env.AQ_URL || 'http://127.0.0.1:15174/farmsim/').href;
assert(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
context.setDefaultTimeout(18000);
const errors = [],
  receipts = [],
  modules = [];
const open = async () => {
  const tab = await context.newPage();
  tab.on('pageerror', (error) => errors.push(error.message));
  tab.on('requestfailed', (req) => {
    if (['script', 'stylesheet'].includes(req.resourceType()) && req.url().startsWith('http:')) {
      console.log(req.url(), req.failure());
    }
  });
  tab.on('request', (req) => {
    if (req.resourceType() === 'script') modules.push(req.url());
  });
  tab.on('response', async (res) => {
    if (res.url().endsWith('/telemetry/readings') && res.ok()) receipts.push(await res.json());
  });
  await tab.goto(url, { waitUntil: 'domcontentloaded' });
  return tab;
};
await context.route(/^https:\/\//, (route) => route.abort());
let page;
const login = async (name, suffix) => {
  await page.locator('form input[type=text]').fill(name);
  await page.locator('form input[type=password]').fill('fixture-' + suffix);
  await page.locator('form button[type=submit]').click();
};
const logout = async () => {
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.locator('form input[type=password]').waitFor();
};
const field = async (farm) => {
  await page.getByText('farm_' + farm, { exact: true }).waitFor();
  await page.getByRole('button', { name: /F-01/ }).click();
  assert.equal(await page.locator('nav').count(), 0);
};
const input = () => page.locator('input[min="-40"]');
const submit = async (value) => {
  await input().fill(String(value));
  await page.locator('form button[type=submit]').click();
  await page.getByText('Saved ' + value + ' cm', { exact: false }).waitFor();
};
try {
  await context.addInitScript(() => localStorage.setItem('agriquill.lang', 'en'));
  page = await open();
  await login('Ann', 'a');
  await field('a');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const files = await page.evaluate(async () =>
    (
      await Promise.all(
        (await caches.keys()).map(async (key) => (await (await caches.open(key)).keys()).map((req) => req.url))
      )
    ).flat()
  );
  assert(files.length && files.every((file) => !file.includes('/api/') && !/FarmMapView|\/App-|maplibre/.test(file)));
  await context.setOffline(true);
  await submit(5);
  await submit(6);
  await page.getByText(/2 waiting/).waitFor();
  await page.close();
  page = await open();
  await field('a');
  await page.getByText(/2 waiting/).waitFor();
  assert.equal(receipts.length, 0);
  console.log('Reopened offline with two pending observations, cached assets', files.length);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForFunction(() => !localStorage.getItem('agriquill.reporter'));
  await page.close();
  await context.setOffline(false);
  page = await open();
  await login('Ben', 'b');
  await field('b');
  assert(!/waiting|farm_a/.test(await page.locator('body').innerText()));
  await logout();
  assert.equal(receipts.length, 0);
  await login('Ann', 'a');
  await field('a');
  await page.waitForFunction(() => !document.body.innerText.includes('waiting'));
  await page.getByText(/2 waiting|1 waiting/).waitFor({ state: 'hidden' });
  await page.waitForFunction(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('agriquill.fieldQueue.v2');
      req.onsuccess = () => resolve(req.result);
    });
    return new Promise((resolve) => {
      const count = db.transaction('entries').objectStore('entries').count();
      count.onsuccess = () => {
        db.close();
        resolve(count.result === 0);
      };
    });
  });
  assert.deepEqual(
    receipts.map((r) => r.stored[0].value),
    [5, 6]
  );
  assert.equal(new Set(receipts.map((r) => r.submission_id)).size, 2);
  assert(receipts.every((r) => r.device_id === 'farm_a-F-01-tube'));
  const latest = await context.request.get(new URL('/api/v1/agriquill/telemetry/latest', url).href, {
    headers: { 'X-AgriQuill-Write-Token': 'fixture-a' },
    params: { device_id: 'farm_a-F-01-tube', metric: 'water_depth_cm' },
  });
  assert.equal((await latest.json()).reading.value, 6);
  console.log('Ben saw no drafts, Ann recovered 5 and 6 cm, independent API read returned 6 cm');
  let releasePhoto;
  const holdPhoto = new Promise((resolve) => {
    releasePhoto = resolve;
  });
  await page.route('**/telemetry/readings/photo', async (route) => {
    await holdPhoto;
    await route.continue();
  });
  const pendingPhoto = page.waitForRequest((req) => req.url().endsWith('/readings/photo'));
  await page.locator('input[type=file]').setInputFiles({
    name: 'synthetic.png',
    mimeType: 'image/png',
    buffer: await page.locator('header').screenshot(),
  });
  await submit(7);
  const request = await pendingPhoto;
  assert.equal(request.method(),'PUT');
  assert.equal(request.headers()['content-type'],'application/octet-stream');
  assert.equal(request.headers()['x-submission'], receipts[2].submission_id);
  const next = page.waitForResponse((r) => r.url().endsWith('/telemetry/readings'));
  await submit(8);
  assert.equal((await (await next).json()).stored[0].value, 8);
  await page.getByText(/1 waiting/).waitFor();
  const attached = page.waitForResponse((r) => r.url().endsWith('/readings/photo'));
  releasePhoto();
  const evidence = await (await attached).json();
  assert.equal(evidence.photo_pending, false);
  assert.match(evidence.evidence, /^sha256:/);
  await page.waitForFunction(() => !document.body.innerText.includes('waiting'));
  assert(!(await page.getByText(/confirmation pending/).count()));
  console.log('8 cm accepted while the 7 cm photo was held, matching attachment receipt cleared the queue');
  await logout();
  await login('Bao', 'buyer');
  await page.getByText('The market is switched off').waitFor();
  await logout();
  await login('Unlinked', 'none');
  await page.getByText(/could not confirm your assignment/).waitFor();
  assert(!modules.some((file) => /FarmMapView|\/App-|maplibre/.test(file)));
  assert.deepEqual(errors, []);
  console.log('Buyer and unassigned routes stayed out of the full map');
} catch (err) {
  console.error(
    errors,
    await page
      ?.locator('body')
      .innerText({ timeout: 1200 })
      .catch(() => 'page unavailable')
  );
  throw err;
} finally {
  await browser.close();
}
