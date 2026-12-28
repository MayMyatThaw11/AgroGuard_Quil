import assert from 'node:assert/strict';
import { capture } from './fieldEvidence.mjs';
import { chromium } from 'playwright-core';

const url = process.env.AQ_URL || 'http://127.0.0.1:15176/farmsim/';
const apiBase = new URL('/api/v1/agriquill', url).href;
assert(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const errors = [];

const api = async (context, method, path, token, body, extraHeaders = {}) => {
  const res = await context.request.fetch(`${apiBase}${path}`, {
    method,
    headers: {
      ...(token ? { [token === 'fixture-grower' ? 'X-AgriQuill-Producer-Token' : 'X-AgriQuill-Write-Token']: token } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...extraHeaders,
    },
    ...(body !== undefined ? { data: body } : {}),
  });
  return { status: res.status(), json: await res.json().catch(() => null) };
};

try {
  const seedCtx = await browser.newContext();
  // 1. Verify private ledger is 401 when signed out on latest backend
  const ledgerCheck = await api(seedCtx, 'GET', '/ledger');
  assert.equal(ledgerCheck.status, 401, `Expected signed-out /ledger 401, got ${ledgerCheck.status}`);

  // 2. Seed a fresh synthetic 5,000 kg rice listing (unique town per run) + two 4,000 kg preorders + offers
  const neededBy = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
  const runTown = `Pathein-${Date.now().toString(36).slice(-4)}`;

  const stock = {
    produce: 'rice',
    qty_kg: 5000,
    ready_on: neededBy,
    town: runTown,
    lat: 16.78,
    lon: 94.73,
  };
  const forbidden = await api(seedCtx, 'POST', '/market/listings', 'fixture-ops', stock);
  assert.equal(forbidden.status, 403);
  const producer = await api(seedCtx, 'GET', '/market/producers/mine', 'fixture-grower');
  assert.equal(producer.status, 200);
  const listing = await api(seedCtx, 'POST', '/market/listings', 'fixture-grower', {
    ...stock, producer_id: producer.json[0].id,
  });
  assert.equal(listing.status, 201, `Listing creation failed: ${JSON.stringify(listing)}`);

  const baoPre = await api(seedCtx, 'POST', '/market/preorders', 'fixture-buyer', {
    produce: 'rice',
    qty_kg: 4000,
    needed_by: neededBy,
    town: runTown,
    lat: 16.78,
    lon: 94.73,
  });
  assert.equal(baoPre.status, 201);

  const beaPre = await api(seedCtx, 'POST', '/market/preorders', 'fixture-buyer-2', {
    produce: 'rice',
    qty_kg: 4000,
    needed_by: neededBy,
    town: runTown,
    lat: 16.78,
    lon: 94.73,
  });
  assert.equal(beaPre.status, 201);

  const baoOffer = await api(seedCtx, 'POST', `/market/preorders/${baoPre.json.id}/offers`, 'fixture-grower', {
    listing_id: listing.json.id,
    qty_kg: 4000,
  });
  assert.equal(baoOffer.status, 201);

  const beaOffer = await api(seedCtx, 'POST', `/market/preorders/${beaPre.json.id}/offers`, 'fixture-grower', {
    listing_id: listing.json.id,
    qty_kg: 4000,
  });
  assert.equal(beaOffer.status, 201);

  // 3. Open two separate browser sessions (Bao and Bea) at 375x812 and expand their newly seeded 4,000 kg orders
  const openBuyer = async (name, code, orderId) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true });
    await ctx.addInitScript(() => localStorage.setItem('agriquill.lang', 'en'));
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', (err) => errors.push(`${name}: ${err.message}`));
    await page.route(/^https:\/\//, (r) => r.abort());
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#si-name').fill(name);
    await page.locator('#si-code').fill(code);
    await page.locator('.si-submit').click();
    const minePromise = page.waitForResponse(
      (r) => r.request().method() === 'GET' && r.url().endsWith('/market/preorders/mine')
    );
    await page.getByRole('tab', { name: 'My orders' }).click();
    const mine = await (await minePromise).json();
    const idx = mine.findIndex((o) => o.id === orderId);
    assert(idx >= 0, `Order ${orderId} missing from /market/preorders/mine`);
    await page.locator('.aq-fm-mk-order-head').nth(idx).click();
    await page.locator('.aq-fm-mk-candidate').first().waitFor();
    return { ctx, page, idx };
  };

  const bao = await openBuyer('Bao', 'fixture-buyer', baoPre.json.id);
  const bea = await openBuyer('Bea', 'fixture-buyer-2', beaPre.json.id);

  // Queue both browser POSTs at the same barrier, then release them together.
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  let arrivals = 0;
  const select = async (buyer, pre, offer, token) => {
    const resource = `/preorders/${pre.json.id}/offers`;
    const path = `${resource}/${offer.json.id}/select`;
    await buyer.page.route('**' + path, async route => {
      if (++arrivals === 2) release();
      await barrier;
      await route.continue();
    });
    const response = buyer.page.waitForResponse(r => r.url().endsWith(path));
    const refresh = buyer.page.waitForResponse(r => r.url().endsWith(resource));
    await buyer.page.getByRole('button', { name: 'Select' }).first().click();
    return { ...buyer, path, token, id: offer.json.id, status: (await response).status(), rows: await (await refresh).json() };
  };
  const results = await Promise.all([
    select(bao, baoPre, baoOffer, 'fixture-buyer'),
    select(bea, beaPre, beaOffer, 'fixture-buyer-2'),
  ]);
  assert.equal(arrivals, 2);
  const [winner, loser] = results.sort((a, b) => a.status - b.status);
  assert.deepEqual([winner.status, loser.status], [200, 409]);
  const refreshedCandidates = loser.rows;
  assert.equal(refreshedCandidates.length, 1);
  assert.equal(refreshedCandidates[0].selectable, false);
  await loser.page.getByText('Full amount unavailable').waitFor();
  await loser.page.getByText(/This offer was not selected/).waitFor();
  assert.equal(await loser.page.getByText(/Could not load this/).count(), 0);
  await capture(loser.page, 'stock-conflict');
  assert(await loser.page.getByRole('button', { name: 'Select' }).first().isDisabled());
  assert.match(await loser.page.locator('.aq-fm-mk-offer').nth(loser.idx).innerText(), /4 t|4,000/);

  const retryWinner = await api(seedCtx, 'POST', '/market' + winner.path, winner.token, {});
  assert.equal(retryWinner.status, 200);

  const sellerOffers = await api(seedCtx, 'GET', '/market/offers/mine', 'fixture-grower');
  assert.equal(sellerOffers.status, 200);
  const selectedOnLot = sellerOffers.json.filter(
    (row) => row.listing_id === listing.json.id && row.status === 'selected'
  );
  const committedKg = selectedOnLot.reduce((sum, row) => sum + row.qty_kg, 0);
  const remainingKg = listing.json.qty_kg - committedKg;
  assert.equal(selectedOnLot.length, 1, `Expected 1 selected offer, got ${JSON.stringify(selectedOnLot)}`);
  assert.equal(selectedOnLot[0].id, winner.id);
  assert.equal(remainingKg, 1000, `Expected 1000 kg remaining, got ${remainingKg}`);
  assert.deepEqual(errors, []);

  console.log(
    JSON.stringify({
      ledger_signed_out_status: ledgerCheck.status,
      listing_id: listing.json.id,
      bao_preorder_id: baoPre.json.id,
      bao_offer_id: baoOffer.json.id,
      bea_preorder_id: beaPre.json.id,
      bea_offer_id: beaOffer.json.id,
      winner_offer: winner.id, winner_status: winner.status,
      loser_offer: loser.id, loser_status: loser.status,
      loser_refreshed_selectable: refreshedCandidates[0].selectable,
      retry_winner_status: retryWinner.status,
      committed_kg: committedKg,
      remaining_kg: remainingKg,
      page_errors: errors.length,
    })
  );

  await bao.ctx.close();
  await bea.ctx.close();
  await seedCtx.close();
} finally {
  await browser.close();
}
