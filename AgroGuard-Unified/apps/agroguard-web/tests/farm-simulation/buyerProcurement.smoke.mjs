import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture } from './fieldEvidence.mjs';

const url = process.env.AQ_URL || 'http://127.0.0.1:15175/farmsim/';
assert(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const errors = [];
const modules = [];
const apiPaths = [];

try {
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true });
  page.setDefaultTimeout(20000);
  const preAuthPaths = [];
  let signedIn = false;
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (req.resourceType() === 'script') modules.push(req.url());
    if (u.pathname.startsWith('/api/')) {
      const entry = `${req.method()} ${u.pathname}`;
      if (!signedIn) preAuthPaths.push(entry);
      else apiPaths.push(entry);
    }
  });
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem('agriquill.lang', 'en'));

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('#si-name').waitFor();
  await page.waitForTimeout(300);
  assert(
    !preAuthPaths.some((p) => /\/contracts\/|\/ledger|\/territory/.test(p)),
    `Unexpected pre-login API calls: ${preAuthPaths.join(', ')}`
  );
  await page.locator('#si-name').fill('Bao');
  await page.locator('#si-code').fill('fixture-buyer');
  signedIn = true;
  apiPaths.length = 0;
  const mePromise = page.waitForResponse(
    (r) => r.url().endsWith('/auth/me') && r.request().method() === 'GET' && r.status() === 200
  );
  await page.locator('.si-submit').click();

  const me = await (await mePromise).json();
  assert.equal(me.workspace, 'buyer');
  assert.equal(me.buyer_kind ?? null, null);

  await page.getByRole('heading', { name: 'Myanmar produce procurement' }).waitFor();
  assert.equal(await page.locator('nav').count(), 0);

  // Verify returning buyer can open My orders directly without selecting location, and tabs/selects meet 44px touch target
  const myOrdersTab = page.getByRole('tab', { name: 'My orders' });
  const findTab = page.getByRole('tab', { name: 'Find supply' });
  const tabBox = await myOrdersTab.boundingBox();
  assert(tabBox && tabBox.height >= 44, `Expected >=44px tab height, got ${tabBox?.height}`);
  const directMine = page.waitForResponse(
    (r) => r.request().method() === 'GET' && r.url().endsWith('/market/preorders/mine')
  );
  await myOrdersTab.click();
  assert.equal((await directMine).status(), 200);
  await page.locator('[data-ui-panel="buyer"]').waitFor();
  await findTab.click();

  // Grab-style Myanmar Region -> Township selection + Confirm (zero raw lat/lon typing)
  const divisionSelect = page.locator('select[name=division]');
  const selectBox = await divisionSelect.boundingBox();
  assert(selectBox && selectBox.height >= 44, `Expected >=44px select height, got ${selectBox?.height}`);
  await divisionSelect.selectOption('ayeyarwady');
  await page.locator('select[name=township]').selectOption('ayy-pathein');
  await page.getByRole('button', { name: /Confirm location/ }).click();

  // Wait briefly on default SupplySearch tab to prove no cooperative surplus call fires
  await page.locator('[data-ui-panel="buyer-shell"]').waitFor();
  await page.waitForTimeout(400);
  assert(!apiPaths.some((p) => p.includes('/market/surplus')), `Unexpected surplus call: ${apiPaths.join(', ')}`);

  // Switch to Orders tab (BuyerBoard) and wait for initial /market/preorders/mine
  const initialMine = page.waitForResponse(
    (r) => r.request().method() === 'GET' && r.url().endsWith('/market/preorders/mine')
  );
  await page.getByRole('tab').nth(1).click();
  await page.locator('[data-ui-panel="buyer"]').waitFor();
  await initialMine;
  const metaText = await page.locator('[data-ui-panel="buyer"] .aq-meta').innerText();
  assert.equal(metaText.trim(), 'Pathein');
  assert(!/cooperative/i.test(await page.locator('body').innerText()));

  // Place a synthetic bulk preorder
  await page.locator('[data-ui-panel="buyer"] .is-head button').click();
  const form = page.locator('.aq-fm-mk-form');
  await form.locator('select').first().selectOption('rice');
  assert(await form.locator('button').last().isDisabled());
  await form.getByLabel('Paddy or milled rice').selectOption('milled');
  const kgInput = form.locator('input[type=number]').first();
  await kgInput.fill('1000');

  const postPromise = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/market/preorders')
  );
  const minePromise = page.waitForResponse(
    (r) => r.request().method() === 'GET' && r.url().endsWith('/market/preorders/mine')
  );
  await form.locator('button').last().click();

  const postRes = await postPromise;
  assert.equal(postRes.status(), 201);
  const created = await postRes.json();
  assert.equal(created.produce, 'rice');
  assert.equal(created.qty_kg, 1000);
  assert.equal(created.form, 'milled');
  assert.equal(created.channel, 'bulk');

  const mineRes = await minePromise;
  assert.equal(mineRes.status(), 200);
  const mine = await mineRes.json();
  if (!mine.some((o) => o.id === created.id)) {
    throw new Error(`Created order ${JSON.stringify(created)} missing from /market/preorders/mine: ${JSON.stringify(mine)}`);
  }
  await page.locator('.aq-fm-mk-offer').first().waitFor();
  await capture(page, 'buyer-own-order');

  const market = new URL('/api/v1/agriquill/market/', url);
  const seller = { 'X-AgriQuill-Producer-Token': 'fixture-grower' };
  const buyer = { 'X-AgriQuill-Write-Token': 'fixture-buyer' };
  const [producer] = await (await page.request.get(new URL('producers/mine', market).href, { headers: seller })).json();
  const params = { produce: 'rice', on: created.needed_by };
  const totals = async headers => {
    const res = await page.request.get(new URL('outlook/towns', market).href, { params, headers });
    assert.equal(res.status(), 200);
    return (await res.json()).find(row => row.town === 'Pathein')?.supply_kg ?? 0;
  };
  const buyerKg = [];
  for (const visible of [true, false]) {
    const lot = await page.request.post(new URL('listings', market).href, {
      headers: seller,
      data: { produce: 'rice', town: 'Pathein', producer_id: producer.id, lat: 16.78, lon: 94.73,
        qty_kg: 730, ready_on: created.needed_by, visible_to_buyers: visible },
    });
    assert.equal(lot.status(), 201);
    assert.equal(await totals(seller), 730);
    buyerKg.push(await totals(buyer));
  }
  assert.deepEqual(buyerKg, [730, 0]);

  assert(!modules.some((file) => /FarmMapView|\/App-|maplibre/.test(file)), 'Loaded producer/admin map chunks');
  assert(!apiPaths.some((p) => /\/admin\/|\/producers|\/contracts\/|\/telemetry\//.test(p)), `Unexpected API paths: ${apiPaths.join(', ')}`);
  assert.deepEqual(errors, []);

  console.log(
    JSON.stringify({
      role: 'buyer',
      account: me.account,
      buyer_kind: me.buyer_kind ?? null,
      order_id: created.id,
      buyerKg,
      produce: created.produce,
      qty_kg: created.qty_kg,
      channel: created.channel,
      town: created.town,
      mine_count: mine.length,
      map_chunks_loaded: false,
      page_errors: errors.length,
    })
  );
} finally {
  await browser.close();
}
