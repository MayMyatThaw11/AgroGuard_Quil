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

async function widths(page, name) {
  const size = page.viewportSize();
  for (const [width, height] of [[320, 640], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await shot(page, `${name}-${width}`);
  }
  await page.setViewportSize(size);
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
  await seller.getByLabel('Card number').fill('pro-000000000000');
  await seller.getByLabel('Card code').fill('AAAAAA');
  await seller.getByLabel('Choose a 4-digit PIN').fill('2468');
  await seller.locator('.si-seller').scrollIntoViewIfNeeded();
  await shot(seller, 'seller-card');
  await seller.getByRole('button', { name: 'Use my farmer card' }).click();
  await seller.getByRole('heading', { name: 'Sell your harvest' }).waitFor();
  await seller.getByText('Selling as Synthetic card holder').waitFor();
  await seller.getByText('Selling from: Pathein').waitFor();
  assert.equal(await seller.getByText('Example', { exact: false }).count(), 0);

  let profileCalls = 0;
  const profiles = '**/market/producers/mine';
  await seller.route(profiles, route => (profileCalls++ ? route.fulfill({ status: 503, json: { detail: 'offline for a test' } }) : route.continue()));
  await seller.reload();
  await seller.getByRole('alert').filter({ hasText: 'This did not work' }).waitFor();
  assert.equal(await seller.getByText('Add your farm so buyers can find you.').count(), 0, 'a failed load must not invite a second profile');
  await shot(seller, 'seller-profile-failed');
  await seller.unroute(profiles);
  await seller.getByRole('button', { name: 'Try again' }).click();
  await seller.getByText('Selling as Synthetic card holder').waitFor();
  assert.equal(await seller.getByRole('alert').count(), 0);

  const sellerTab = name => seller.getByRole('tab', { name, exact: true }).click();
  await seller.locator('[data-next=harvest]').waitFor();
  await shot(seller, 'seller-today');
  await seller.getByRole('button', { name: 'Add harvest' }).click();
  await seller.getByLabel('Paddy or milled rice').selectOption('paddy');
  await seller.getByRole('button', { name: '5 t', exact: true }).click();
  await seller.getByRole('button', { name: 'Today', exact: true }).click();
  await shot(seller, 'seller-listing');
  const saved = seller.waitForResponse(r => r.url().endsWith('/market/listings') && r.request().method() === 'POST');
  await seller.getByRole('button', { name: 'Save harvest' }).click();
  assert.equal((await saved).status(), 201);
  await seller.getByText('Harvest saved.', { exact: true }).waitFor();
  await seller.getByText('Hidden from buyers').waitFor();
  await seller.getByText('Your saved harvest').scrollIntoViewIfNeeded();
  await shot(seller, 'seller-hidden');
  const lotId = await seller.locator('[data-lot]').getAttribute('data-lot');
  const seen = async () => {
    const found = await buyerApi.get(market + '/supply?produce=rice&form=paddy&lat=16.78&lon=94.73&radius_km=100');
    assert.equal(found.status(), 200, await found.text());
    return (await found.text()).includes(lotId);
  };
  assert.equal(await seen(), false, 'a saved harvest stays hidden until the farmer shows it');
  await seller.getByRole('button', { name: 'Show to buyers…' }).click();
  assert(await seller.getByRole('button', { name: 'Show to buyers', exact: true }).isDisabled());
  await seller.getByLabel('How far').selectOption('25');
  await seller.getByLabel(/I agree that buyers can see/).check();
  await shot(seller, 'seller-share');
  await seller.getByRole('button', { name: 'Show to buyers', exact: true }).click();
  await seller.getByText(/^Buyers searching within 25 km can see it until/).waitFor();
  assert.equal(await seen(), true, 'a shown harvest is found by a buyer inside the distance');
  await seller.reload();
  await sellerTab('My harvest');
  await seller.getByText(/^Buyers searching within 25 km can see it until/).waitFor();
  await shot(seller, 'seller-shared');
  await sellerTab('Today');
  await seller.getByText('Orders from buyers who are not verified yet count as half.').first().waitFor();
  const offer = seller.getByRole('button', { name: 'Offer my harvest' });
  if (!(await offer.count())) await seller.locator('.aq-tabs [role=tab]').first().click();
  await offer.first().waitFor();
  await shot(seller, 'seller-buyers');
  await offer.first().click();
  await seller.getByRole('button', { name: 'Offer sent' }).or(seller.locator('.aq-proc-say')).first().waitFor();
  await sellerTab('Sales');
  await seller.getByText('Waiting for the buyer to choose').first().waitFor();

  const buyer = await open();
  await buyer.locator('#si-name').fill('Bao');
  await buyer.locator('#si-code').fill('fixture-buyer');
  await buyer.locator('.si-submit').click();
  await buyer.locator('select[name=division]').waitFor();
  await shot(buyer, 'buyer-location');
  await buyer.locator('select[name=division]').selectOption('ayeyarwady');
  await buyer.locator('select[name=township]').selectOption('ayy-pathein');
  await buyer.getByRole('button', { name: /Confirm location/ }).click();
  const search = buyer.locator('.aq-fm-mk-form');
  await search.getByRole('radio', { name: /rice/i }).check();
  await search.getByLabel('Paddy or milled rice').selectOption('paddy');
  await shot(buyer, 'buyer-search');
  await search.getByRole('button').last().click();
  await buyer.locator('.aq-fm-supply-row').first().waitFor();
  await buyer.locator('.aq-fm-supply-row').first().scrollIntoViewIfNeeded();
  await shot(buyer, 'buyer-found');
  await buyer.getByRole('checkbox', { name: /Add to basket/ }).first().check();
  await buyer.getByText('5 t chosen of 1 t').waitFor();
  await shot(buyer, 'buyer-basket');
  await widths(buyer, 'buyer-basket');
  await buyer.locator('.aq-proc > header select').selectOption('my');
  await shot(buyer, 'buyer-found-my');
  await widths(buyer, 'buyer-found-my');
  await buyer.locator('.aq-proc > header select').selectOption('en');
  await buyer.getByRole('button', { name: 'Change location' }).click();
  const openOrder = async () => {
    await buyer.getByRole('tab', { name: 'My orders' }).click();
    await buyer.locator('.aq-fm-mk-order-head').first().click();
    await buyer.locator('.aq-fm-mk-candidate').first().waitFor();
  };
  await openOrder();
  await buyer.getByText('If you select this farm, you agree to pay 5,000,000 MMK for 5,000 kg, plus transport. You pay the farmer only for the kg you accept.').waitFor();
  await buyer.getByText(/MMK per kg with transport$/).waitFor();
  await shot(buyer, 'buyer-offer');
  const language = buyer.locator('.aq-proc > header select');
  await language.selectOption('my');
  await buyer.locator('.aq-fm-mk-candidate').getByText(/ပိဿာ/).first().waitFor();
  await buyer.locator('.aq-fm-mk-candidate').first().scrollIntoViewIfNeeded();
  await shot(buyer, 'buyer-offer-my');
  await widths(buyer, 'buyer-offer-my');
  await language.selectOption('en');
  const sale = page => page.locator('.aq-sale').first();
  const pair = async step => {
    for (const [who, page] of [['farmer', seller], ['buyer', buyer]]) {
      for (const tongue of ['my', 'en']) {
        await page.locator('.aq-proc > header select').selectOption(tongue);
        for (const width of [360, 1440]) {
          await page.setViewportSize({ width, height: 800 });
          await sale(page).evaluate(el => el.scrollIntoView({ block: 'start' }));
          await page.evaluate(() => scrollBy(0, -12));
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), step + who + tongue + width + ' overflow');
          await shot(page, ['pair', step, who, tongue, width].join('-'));
        }
      }
      await page.setViewportSize({ width: 360, height: 800 });
    }
    const facts = page => sale(page).locator('.aq-fm-facts dd, .aq-fm-money-due').allInnerTexts();
    if (step !== '1-offered') assert.deepEqual((await facts(seller)).filter(x => !/km$/.test(x)), (await facts(buyer)).filter(x => !/km$/.test(x)), step + ' differs between farmer and buyer');
  };
  const sellerSales = async () => {
    await seller.reload();
    await sellerTab('Sales');
    await sale(seller).waitFor();
  };
  const turn = async (page, act, mine) => page.locator(`.aq-turn[data-act=${act}][data-mine=${mine}]`).first().waitFor();
  await turn(buyer, 'choose', true);
  await pair('1-offered');
  await buyer.getByRole('button', { name: 'Select' }).first().click();
  await buyer.getByText('Waiting for the farmer to arrange transport').waitFor();
  await sellerSales();
  await turn(seller, 'transport', true);
  await pair('2-chosen');
  await seller.getByRole('button', { name: 'Arrange transport' }).click();
  await seller.getByRole('button', { name: /back/i }).first().click();
  await sellerSales();
  await seller.getByText('Waiting for the buyer to confirm delivery').waitFor();
  await buyer.reload();
  await openOrder();
  await turn(buyer, 'confirm', true);
  await pair('3-on-the-way');
  await buyer.getByText('Cancel this sale').click();
  assert(await buyer.getByRole('button', { name: 'Cancel sale' }).isDisabled(), 'a cancellation needs a reason');
  await shot(buyer, 'buyer-selected');
  await buyer.getByText('Cancel this sale').click();
  await buyer.getByRole('button', { name: 'Confirm delivery' }).click();
  await buyer.getByLabel('Not accepted (kg)').fill('250');
  assert(await buyer.getByRole('button', { name: 'Save delivery' }).isDisabled());
  await buyer.getByLabel('Why it was not accepted').fill('Wet sacks');
  await buyer.getByText('Accepted: 4,750 kg').waitFor();
  await shot(buyer, 'buyer-delivery');
  await buyer.getByRole('button', { name: 'Save delivery' }).click();
  await buyer.getByText('Still owed: 4,750,000 MMK').waitFor();
  await buyer.getByText('Your turn: pay 4,750,000 MMK').waitFor();
  await buyer.getByText(/farmer still has to decide/).waitFor();

  await seller.reload();
  await seller.getByText('A sale needs your answer').waitFor();
  await shot(seller, 'seller-answer');
  await seller.getByRole('button', { name: 'Open the sale' }).click();
  await seller.getByText('Your turn: decide about the 250 kg not accepted').waitFor();
  await pair('4-goods-not-accepted');
  const report = async (reference, mmk) => {
    await buyer.locator('.aq-sale').getByRole('button', { name: 'I have paid' }).click();
    await buyer.getByLabel('Payment reference').fill(reference);
    await buyer.getByLabel('Amount paid (MMK)').fill(mmk);
    await buyer.getByRole('button', { name: 'Tell the farmer' }).click();
    await buyer.getByLabel('Payment reference').waitFor({ state: 'detached' });
  };
  await report('KBZ-1', '3000000');
  await buyer.getByText('Still owed: 4,750,000 MMK').waitFor();
  await sellerSales();
  await seller.getByRole('button', { name: '3,000,000 MMK arrived' }).click();
  await seller.getByText('Still owed: 1,750,000 MMK').waitFor();
  assert.equal(await seller.getByRole('button', { name: 'Mark as fully paid' }).count(), 0, 'money is still owed');
  assert.equal(await seller.getByText(/^KBZ-1/).count(), 1);
  await seller.getByLabel('What you checked').fill('Dried again and checked');
  await shot(seller, 'seller-payment');
  await seller.getByRole('button', { name: 'Return to stock' }).click();
  await seller.getByLabel('What you checked').waitFor({ state: 'detached' });

  await buyer.reload();
  await openOrder();
  await buyer.getByText('Still owed: 1,750,000 MMK').waitFor();
  await shot(buyer, 'buyer-balance');
  await widths(buyer, 'buyer-balance');
  const rows = await (await buyerApi.get(`${market}/preorders/${orderId}/offers`)).json();
  assert.equal(rows[0].settlement.outstanding_mmk, 1750000);
  assert.equal(rows[0].accepted_kg, 4750);

  await sellerSales();
  await pair('5-part-paid');
  await report('KBZ-2', '1750000');
  await turn(buyer, 'check-payment', false);
  await sellerSales();
  await turn(seller, 'check-payment', true);
  await pair('6-check-payment');
  await seller.getByRole('button', { name: '1,750,000 MMK arrived' }).click();
  await turn(seller, 'done', false);
  await buyer.reload();
  await openOrder();
  await turn(buyer, 'done', false);
  await pair('7-paid');
  assert.equal(await seller.getByText('Your first sale').count(), 0, 'the first-sale road is finished');

  const entry = async (type, reference, fill) => {
    await seller.getByText('Record money received').click();
    await seller.locator('.aq-fm-group select').first().selectOption(type);
    await seller.getByLabel('Payment reference').fill(reference);
    await fill();
    await seller.getByRole('button', { name: 'Save entry' }).click();
  };
  await entry('payment', 'Cash twice', () => seller.getByLabel('Amount (MMK)').fill('250000'));
  await seller.getByText('Overpaid by 250,000 MMK').waitFor();
  await buyer.reload();
  await openOrder();
  await buyer.getByText('Overpaid by 250,000 MMK').waitFor();
  assert.equal(await buyer.getByText(/Still owed: -/).count(), 0);
  await pair('8-overpaid');
  await seller.reload();
  await sellerSales();
  await entry('reversal', 'Undo cash twice', async () => {
    await seller.getByLabel('Entry to undo').selectOption('Cash twice');
    await seller.getByLabel('Reason').fill('Entered twice');
  });
  await seller.getByText('Paid in full').waitFor();

  await seller.getByRole('button', { name: 'Sign out' }).click();
  await seller.getByText(/farmer card works only once/).waitFor();
  await shot(seller, 'seller-sign-out');
  await seller.getByRole('button', { name: 'Stay signed in' }).click();
  await seller.evaluate(() => localStorage.setItem('agriquill.lang', 'my'));
  await seller.context().addInitScript(() => localStorage.setItem('agriquill.lang', 'my'));
  await seller.reload();
  await seller.getByRole('heading', { name: 'သင့်သီးနှံ ရောင်းရန်' }).waitFor();
  await seller.locator('[data-next]').waitFor();
  await shot(seller, 'seller-my');
  await widths(seller, 'seller-my');
  await sellerTab('ကျွန်ုပ်၏ သီးနှံ');
  await shot(seller, 'seller-harvest-my');
  await sellerTab('အရောင်းများ');
  await seller.getByText(/ငွေ အပြည့်ပေးပြီး/).first().waitFor();
  await shot(seller, 'seller-sales-my');
  await seller.getByRole('button', { name: 'ထွက်ရန်' }).click();
  await seller.getByRole('button', { name: 'ဤဖုန်းမှ ဖယ်ရှားမည်' }).click();
  await seller.locator('#si-name').waitFor();
  assert.equal(await seller.evaluate(() => localStorage.getItem('agriquill.producerToken') || ''), '');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ order: orderId, accepted_kg: 4750, outstanding_mmk: 0 }));
} catch (error) {
  for (const [i, page] of browser.contexts().flatMap(c => c.pages()).entries()) await capture(page, 'sale-failure-' + i);
  throw error;
} finally {
  await browser.close();
}
