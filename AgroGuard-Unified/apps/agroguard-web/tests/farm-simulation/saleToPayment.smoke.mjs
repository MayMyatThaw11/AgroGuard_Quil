import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture } from './fieldEvidence.mjs';

const url = process.env.AQ_URL || 'http://127.0.0.1:15176/farmsim/';
const market = new URL('/api/v1/agriquill/market', url).href;
assert(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];

async function open(lang = 'en') {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true });
  await context.addInitScript(l => localStorage.setItem('agriquill.lang', l), lang);
  await context.route(/^https:\/\//, route => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return page;
}
async function shot(page, name) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow');
  await capture(page, name);
}

try {
  const buyerApi = (await browser.newContext({ extraHTTPHeaders: { 'X-AgriQuill-Write-Token': 'fixture-buyer' } })).request;
  const needed = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
  const order = await buyerApi.post(market + '/preorders', { data: {
    produce: 'rice', form: 'paddy', qty_kg: 5000, needed_by: needed, town: 'Pathein', lat: 16.78, lon: 94.73,
    price_offer_mmk_kg: 1000,
  } });
  assert.equal(order.status(), 201, await order.text());
  const orderId = (await order.json()).id;

  const seller = await open();
  await seller.getByText('Sell with a farmer card').click();
  await seller.getByLabel('Profile number').fill('pro-000000000000');
  await seller.getByLabel('Code', { exact: true }).fill('AAAAAA');
  await seller.getByLabel('Choose a 4-digit PIN').fill('2468');
  await seller.locator('.si-seller').scrollIntoViewIfNeeded();
  await shot(seller, 'seller-card');
  await seller.getByRole('button', { name: 'Take control of a profile' }).click();
  await seller.getByRole('heading', { name: 'Sell your harvest' }).waitFor();
  await seller.getByText('Synthetic card holder, Pathein').waitFor();
  assert.equal(await seller.getByText('Example', { exact: false }).count(), 0);

  await seller.getByLabel('Paddy or milled rice').selectOption('paddy');
  await seller.getByRole('button', { name: '5 t', exact: true }).click();
  await seller.getByRole('button', { name: 'Today', exact: true }).click();
  await seller.locator('.aq-fm-mk-form details summary').click();
  await seller.locator('.aq-fm-mk-form details input[type=checkbox]').check();
  await shot(seller, 'seller-listing');
  const saved = seller.waitForResponse(r => r.url().endsWith('/market/listings') && r.request().method() === 'POST');
  await seller.getByRole('button', { name: 'Save harvest' }).click();
  assert.equal((await saved).status(), 201);
  const offer = seller.getByRole('button', { name: 'Offer my harvest' });
  if (!(await offer.count())) await seller.getByRole('tab').first().click();
  await offer.first().click();
  await seller.getByText(/^Waiting for/).first().waitFor();

  const buyer = await open();
  await buyer.locator('#si-name').fill('Bao');
  await buyer.locator('#si-code').fill('fixture-buyer');
  await buyer.locator('.si-submit').click();
  const openOrder = async () => {
    await buyer.getByRole('tab', { name: 'My orders' }).click();
    await buyer.locator('.aq-fm-mk-order-head').first().click();
    await buyer.locator('.aq-fm-mk-candidate').first().waitFor();
  };
  await openOrder();
  await buyer.getByRole('button', { name: 'Select' }).first().click();
  await buyer.getByRole('button', { name: 'Confirm delivery' }).click();
  await buyer.getByLabel('Not accepted (kg)').fill('250');
  assert(await buyer.getByRole('button', { name: 'Save delivery' }).isDisabled());
  await buyer.getByLabel('Why it was not accepted').fill('Wet sacks');
  await buyer.getByText('Accepted: 4,750 kg').waitFor();
  await shot(buyer, 'buyer-delivery');
  await buyer.getByRole('button', { name: 'Save delivery' }).click();
  await buyer.getByText('Still owed: 4,750,000 MMK').waitFor();
  await buyer.getByText(/farmer still has to decide/).waitFor();

  await seller.reload();
  await seller.getByText('Still owed: 4,750,000 MMK').waitFor();
  await seller.getByText('Record money received').click();
  const pay = async () => {
    await seller.getByLabel('Payment reference').fill('KBZ-1');
    await seller.getByLabel('Amount (MMK)').fill('3000000');
    const done = seller.waitForResponse(r => r.url().endsWith('/settlement') && r.request().method() === 'POST');
    await seller.getByRole('button', { name: 'Save entry' }).click();
    assert.equal((await done).status(), 200);
    await seller.getByText('Still owed: 1,750,000 MMK').waitFor();
  };
  await pay();
  await pay();
  assert.equal(await seller.getByText(/^KBZ-1/).count(), 1);
  await seller.getByLabel('What you checked').fill('Dried again and checked');
  await shot(seller, 'seller-payment');
  await seller.getByRole('button', { name: 'Return to stock' }).click();
  await seller.getByLabel('What you checked').waitFor({ state: 'detached' });

  await buyer.reload();
  await openOrder();
  await buyer.getByText('Still owed: 1,750,000 MMK').waitFor();
  await shot(buyer, 'buyer-balance');
  const rows = await (await buyerApi.get(`${market}/preorders/${orderId}/offers`)).json();
  assert.equal(rows[0].settlement.outstanding_mmk, 1750000);
  assert.equal(rows[0].accepted_kg, 4750);

  await seller.getByRole('button', { name: 'Sign out' }).click();
  await seller.getByText(/farmer card works only once/).waitFor();
  await shot(seller, 'seller-sign-out');
  await seller.getByRole('button', { name: 'Stay signed in' }).click();
  await seller.evaluate(() => localStorage.setItem('agriquill.lang', 'my'));
  await seller.context().addInitScript(() => localStorage.setItem('agriquill.lang', 'my'));
  await seller.reload();
  await seller.getByRole('heading', { name: 'သင့်သီးနှံ ရောင်းရန်' }).waitFor();
  await seller.getByText(/ကျန်ငွေ/).first().waitFor();
  await shot(seller, 'seller-my');
  await seller.getByRole('button', { name: 'ထွက်ရန်' }).click();
  await seller.getByRole('button', { name: 'ဤဖုန်းမှ ဖယ်ရှားမည်' }).click();
  await seller.locator('#si-name').waitFor();
  assert.equal(await seller.evaluate(() => localStorage.getItem('agriquill.producerToken') || ''), '');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ order: orderId, accepted_kg: 4750, outstanding_mmk: 1750000 }));
} catch (error) {
  for (const [i, page] of browser.contexts().flatMap(c => c.pages()).entries()) await capture(page, 'sale-failure-' + i);
  throw error;
} finally {
  await browser.close();
}
