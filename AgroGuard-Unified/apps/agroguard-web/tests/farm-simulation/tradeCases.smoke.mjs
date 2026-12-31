import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture, openSurface, assertZoom, rotate, tabTo } from './fieldEvidence.mjs';
import { translate } from '../../src/features/farm-simulation/lib/i18n.ts';

const base = new URL(process.env.AQ_URL);
assert(['127.0.0.1', 'localhost'].includes(base.hostname));
const surface = process.env.AQ_SURFACE || 'P';
const lang = process.env.AQ_LANGUAGE || 'en';
const my = lang === 'my';
const say = (en, burmese) => (my ? burmese : en);
const t = (key, vars) => translate(lang, key, vars);
const n = value => value.toLocaleString('en');
const touch = ['P', 'T'].includes(surface);
const market = new URL('/api/v1/agriquill/market', base).href;
const iso = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
const pages = [];
const CARD = 'pro-000000000000';
const PLACE = { town: 'Pathein', lat: 16.78, lon: 94.73 };

const pickCrop = (form, produce) => form.locator(`input[type=radio][value=${produce}]`).check();
const sellerView = (page, index) => activate(page, page.locator('.aq-role-tabs [role=tab]').nth(index));
const pickForm = (form, value) => form.getByLabel(say('Paddy or milled rice', 'စပါး သို့မဟုတ် ဆန်')).selectOption(value);
const showOrders = page => activate(page, page.getByRole('tab').nth(1));

const web = await browser.newContext();
async function call(who, method, path, data, expected = method === 'POST' ? [200, 201] : [200]) {
  const response = await web.request.fetch(market + path, {
    method, headers: who, ...(data === undefined ? {} : { data }),
  });
  assert(expected.includes(response.status()), `${method} ${path} gave ${response.status()} ${await response.text()}`);
  return response.json();
}
const token = value => ({ 'X-AgriQuill-Write-Token': value });
const bao = token('fixture-buyer');
const inspector = token('fixture-inspector');

async function open(extra = {}) {
  const page = await openSurface(browser, surface);
  pages.push(page);
  page.setDefaultTimeout(25000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https:\/\//, route => route.abort());
  await page.addInitScript(items => Object.entries(items).forEach(([k, v]) => localStorage.setItem(k, v)), { 'agriquill.lang': lang, ...extra });
  await page.goto(base.href);
  if (surface === 'Z') await assertZoom(page);
  return page;
}
async function activate(page, target) {
  if (touch) return target.tap();
  await tabTo(page, target, 200);
  await page.keyboard.press(await target.evaluate(el => el.type === 'checkbox') ? 'Space' : 'Enter');
}
async function shot(page, state, target) {
  if (target) await target.evaluate(el => el.scrollIntoView({ block: 'center' }));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), state + ' overflow');
  await capture(page, [surface, lang, state].join('-'));
}
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

try {
  const claimed = await call({}, 'POST', `/producers/${CARD}/claim`, { code: 'AAAAAA', pin: '2468' });
  const grower = { 'X-AgriQuill-Producer-Token': claimed.device_token };
  const stock = (kg, ready, form, extra = {}) => call(grower, 'POST', '/listings', {
    producer_id: CARD, produce: 'rice', form, qty_kg: kg, ready_on: iso(ready), ...PLACE, ...extra,
  });
  const me = await (await web.request.get(new URL('/api/v1/agriquill/auth/me', base).href, { headers: inspector })).json();
  if (me.assignment_revision) inspector['X-AgriQuill-Assignment'] = `${me.account}@${me.assignment_revision}`;
  const probe = await stock(5000, 0, 'paddy', { ask_mmk_kg: 1000 });
  await call(grower, 'POST', `/listings/${probe.id}/consent`, { share: true, days: 14 });
  const query = `/supply?produce=rice&form=paddy&lat=${PLACE.lat}&lon=${PLACE.lon}&radius_km=50&kg=5000`;
  const rowsOf = async () => (await call(bao, 'GET', query)).groups.flatMap(g => g.listings);
  const freight = (await rowsOf())[0].landed_low - 1000;
  const ask = Math.round(1035 - freight);
  await call(grower, 'POST', `/listings/${probe.id}/consent`, { share: false });
  const paddy = await stock(5000, 0, 'paddy', { ask_mmk_kg: ask });
  assert.equal(paddy.id, probe.id);
  const milled = await stock(500, 0, 'milled', { ask_mmk_kg: 2000 });
  const early = await stock(3000, 10, 'paddy');
  await call(grower, 'POST', `/listings/${milled.id}/consent`, { share: true, days: 14 });

  const seller = await open({ 'agriquill.producerToken': claimed.device_token });
  const card = id => seller.locator(`[data-lot="${id}"]`);
  await sellerView(seller, 1);
  await card(early.id).getByText(say('You can show it to buyers once it is harvested.', 'ရိတ်ပြီးမှ ဝယ်သူများကို ပြနိုင်သည်။')).waitFor();
  assert.equal(await card(early.id).getByRole('button').count(), 0, 'a harvest that is not ready offers no way to show it');
  await shot(seller, 'early', card(early.id));
  const share = async km => {
    const lot = card(paddy.id);
    await lot.getByText(say('Hidden from buyers', 'ဝယ်သူများ မမြင်ရပါ')).waitFor();
    await activate(seller, button(lot, say('Show to buyers…', 'ဝယ်သူများကို ပြရန်…')));
    const agree = lot.getByRole('checkbox');
    const confirm = button(lot, say('Show to buyers', 'ဝယ်သူများကို ပြရန်'));
    assert(await confirm.isDisabled());
    await activate(seller, agree);
    await lot.getByRole('combobox').selectOption(String(km));
    assert.equal(await agree.isChecked(), false, 'a wider search needs a new yes');
    assert(await confirm.isDisabled());
    await activate(seller, agree);
    await shot(seller, 'consent-' + km, lot);
    await activate(seller, confirm);
    await lot.getByText(my ? new RegExp(`${km} km အတွင်းမှ`) : new RegExp(`within ${km} km`)).waitFor();
  };
  await share(25);

  const buyer = await open();
  await buyer.locator('#si-name').fill('Bao');
  await buyer.locator('#si-code').fill('fixture-buyer');
  await activate(buyer, buyer.locator('.si-submit'));
  await buyer.locator('select[name=division]').selectOption('ayeyarwady');
  await buyer.locator('select[name=township]').selectOption('ayy-pathein');
  await activate(buyer, buyer.getByRole('button', { name: say(/Confirm location/, /အတည်ပြု/) }));
  const search = buyer.locator('.aq-fm-mk-form').first();
  await pickCrop(search, 'rice');
  await pickForm(search, 'paddy');
  await search.locator('input[type=number]').first().fill('5000');
  await activate(buyer, search.locator('summary'));
  await search.getByLabel(t('farmMap.supply.budget')).fill('1035');
  await activate(buyer, button(search, t('farmMap.supply.search')));
  const found = buyer.locator('.aq-fm-supply-row');
  await found.first().waitFor();
  const [risk] = (await rowsOf()).filter(row => row.id === paddy.id);
  assert.equal(risk.landed_low, 1035);
  assert(risk.landed_high > 1035);
  assert.equal(await found.count(), 1, 'milled rice, hidden and unready harvests stay out of a paddy search');
  const seen = await found.innerText();
  assert(seen.includes(t('farmMap.supply.landed', { low: n(risk.landed_low), high: n(risk.landed_high) })), seen);
  assert(seen.includes(say('May exceed budget', 'ဘတ်ဂျက် ကျော်နိုင်သည်')), seen);
  assert(seen.includes(n(Math.round((risk.landed_high - 1035) * 5000))), seen);
  assert(seen.includes(say('Transport is an estimate, not a quote.', 'သယ်ယူခသည် ခန့်မှန်းသာ ဖြစ်သည်။')), seen);
  await shot(buyer, 'cost-risk', found);

  const order = await call(bao, 'POST', '/preorders', {
    produce: 'rice', form: 'paddy', qty_kg: 5000, needed_by: iso(21), ...PLACE, spec: { grade: 'A', max_moisture_pct: 14 },
  });
  const offered = (id, listing, kg) => call(grower, 'POST', `/preorders/${id}/offers`, { listing_id: listing, qty_kg: kg });
  await call(grower, 'POST', `/preorders/${order.id}/offers`, { listing_id: milled.id, qty_kg: 500 }, [422]);
  const first = await offered(order.id, paddy.id, 5000);
  const openOrder = async index => {
    await showOrders(buyer);
    await activate(buyer, buyer.locator('.aq-fm-mk-order-head').nth(index));
    await buyer.locator('.aq-fm-mk-candidate').first().waitFor();
  };
  await openOrder(0);
  const offer = buyer.locator('.aq-fm-mk-candidate').last();
  const select = button(offer, t('farmMap.buyer.select'));
  const inspect = body => call(inspector, 'POST', `/listings/${paddy.id}/inspection`, { evidence: 'Sample slip 7', inspected_on: iso(-1), ...body });
  const refresh = () => activate(buyer, button(offer, say('Refresh', 'ပြန်စစ်ရန်')));
  await offer.getByText(say('grade: needs an inspection, moisture: needs an inspection', 'အဆင့်: စစ်ဆေးချက် မရှိသေးပါ, အစိုဓာတ်: စစ်ဆေးချက် မရှိသေးပါ')).waitFor();
  assert(await select.isDisabled());
  await shot(buyer, 'spec-unknown', offer);
  await inspect({ outcome: 'rejected', grade: 'A', moisture_pct: 13 });
  await refresh();
  await offer.getByText(say('grade: does not match, moisture: does not match', 'အဆင့်: မကိုက်ညီပါ, အစိုဓာတ်: မကိုက်ညီပါ')).waitFor();
  assert(await select.isDisabled());
  await shot(buyer, 'spec-rejected', offer);
  await call(bao, 'POST', `/preorders/${order.id}/offers/${first.id}/select`, {}, [409]);
  await inspect({ outcome: 'accepted', grade: 'A', moisture_pct: 13 });
  await refresh();
  await offer.getByText(n(ask * 5000)).first().waitFor();
  assert.equal(await select.isDisabled(), false);
  if (surface === 'T') await rotate(buyer);
  await shot(buyer, 'spec-passed', offer);
  await activate(buyer, select);
  await offer.getByText(say('Waiting for the farmer to arrange transport', 'လယ်သမား သယ်ယူရေး စီစဉ်ရန် စောင့်နေသည်')).waitFor();

  await seller.reload();
  await sellerView(seller, 2);
  const sale = seller.locator('.aq-sale');
  await sale.first().waitFor();
  const cancel = sale.locator('details').filter({ hasText: say('Cancel this sale', 'ဤရောင်းချမှု ပယ်ဖျက်ရန်') });
  await activate(seller, cancel.locator('summary'));
  await cancel.locator('input').fill('Truck did not come');
  await activate(seller, button(cancel, say('Cancel sale', 'ပယ်ဖျက်မည်')));
  await sale.getByText(say(/ended\. The goods are yours/, /သင့်ထံ ပြန်ရောက်သည်/)).waitFor();
  await seller.reload();
  await sellerView(seller, 1);
  await card(paddy.id).getByText(say('Hidden from buyers', 'ဝယ်သူများ မမြင်ရပါ')).waitFor();
  assert.equal((await rowsOf()).length, 0, 'a cancelled sale leaves the harvest private');
  const compare = seller.locator('details').filter({ hasText: say('Compare other ways to sell', 'အခြားရောင်းရန်နည်းများ နှိုင်းယှဉ်ရန်') });
  await activate(seller, compare.locator('summary'));
  await compare.locator('input').first().fill('4800000');
  const ways = compare.locator('fieldset');
  const want = [[5000, 930, 80000, 4570000, 230000], [4750, 1020, 350000, 4495000, 305000], [4750, 1020, 200000, 4645000, 155000]];
  for (const [i, [kg, price, transport, cash, loss]] of want.entries()) {
    const fields = ways.nth(i).locator('input');
    await fields.nth(0).fill(String(kg));
    await fields.nth(1).fill(String(price));
    await fields.nth(3).fill('0');
    await ways.nth(i).getByText(say(/Not known yet: transport cost/, /မသိသေးသည်: သယ်ယူခ/)).waitFor();
    assert(!(await ways.nth(i).innerText()).includes(n(cash)), 'no net amount without the transport cost');
    if (i === 0) await shot(seller, 'fallback-missing', ways.nth(i));
    await fields.nth(2).fill(String(transport));
    const text = await ways.nth(i).innerText();
    assert(text.includes(`${say('Cash after selling costs', 'ရောင်းပြီး လက်ကျန်')}: ${n(cash)} MMK`), text);
    assert(text.includes(`${say('Loss after growing cost', 'အရှုံး')}: ${n(loss)} MMK`), text);
    await shot(seller, 'fallback-' + (i + 1), ways.nth(i));
  }
  assert.equal((await rowsOf()).length, 0, 'comparing never shows the harvest');
  await share(50);
  assert.equal((await rowsOf()).length, 1);

  const second = await offered(order.id, paddy.id, 5000);
  await buyer.reload();
  await openOrder(0);
  const live = buyer.locator('.aq-fm-mk-candidate').filter({ has: button(buyer, t('farmMap.buyer.select')) });
  await buyer.locator('.aq-fm-mk-candidate').getByText(say('This sale ended', 'ဤရောင်းချမှု ရပ်ဆိုင်းပြီး')).waitFor();
  await shot(buyer, 'ended');
  await activate(buyer, button(live, t('farmMap.buyer.select')));
  const chosen = buyer.locator('.aq-fm-mk-candidate').filter({ hasNotText: say('This sale ended', 'ဤရောင်းချမှု ရပ်ဆိုင်းပြီး') });
  await activate(buyer, button(chosen, t('farmMap.buyer.confirm')));
  const boxes = chosen.locator('.aq-fm-mk-delivery input');
  await boxes.nth(1).fill('250');
  assert(await button(chosen, t('farmMap.buyer.saveDelivery')).isDisabled(), 'a rejection needs a reason');
  await boxes.nth(2).fill('Wet sacks');
  await activate(buyer, button(chosen, t('farmMap.buyer.saveDelivery')));
  const owed = kyat => say(`Still owed: ${n(kyat)} MMK`, `ကျန်ငွေ: ${n(kyat)} MMK`);
  const total = ask * 4750;
  await chosen.getByText(owed(total)).waitFor();
  const arrival = await chosen.innerText();
  for (const kg of [5000, 250, 4750]) assert(arrival.includes(`${n(kg)} kg`), arrival);
  assert(arrival.includes('Wet sacks'));
  await shot(buyer, 'delivered', chosen);
  const receipt = { arrived_kg: 5000, rejected_kg: 250, reason: 'Wet sacks' };
  await call(bao, 'POST', `/offers/${second.id}/delivery`, receipt);
  await call(bao, 'POST', `/offers/${second.id}/delivery`, { ...receipt, rejected_kg: 0 }, [409]);
  const left = async () => (await call(grower, 'GET', '/listings/mine')).find(row => row.id === paddy.id).left_kg;
  assert.equal(await left(), 0, 'disputed kilograms cannot be sold');

  await seller.reload();
  await sellerView(seller, 2);
  const due = sale.filter({ hasText: owed(total) });
  await due.getByText(/250 kg/).first().waitFor();
  await shot(seller, 'disputed', due.getByText(/250 kg/).first());
  await due.getByLabel(say('What you checked', 'စစ်ဆေးတွေ့ရှိချက်')).fill('Dried and checked');
  await activate(seller, button(due, say('Return to stock', 'ရောင်းရန် ပြန်ထည့်')));
  await due.getByLabel(say('What you checked', 'စစ်ဆေးတွေ့ရှိချက်')).waitFor({ state: 'detached' });
  assert.equal(await left(), 250);

  const paying = seller.locator('.aq-sale[data-status=delivered]');
  const money = paying.locator('details').filter({ hasText: say('Record money received', 'ရငွေ မှတ်တမ်းတင်ရန်') });
  await activate(seller, money.locator('summary'));
  const entry = async (kind, reference, { mmk, note, undo }, remaining) => {
    await money.locator('select').first().selectOption(kind);
    await money.getByLabel(say('Payment reference', 'ငွေလွှဲ ရည်ညွှန်းနံပါတ်')).fill(reference);
    if (mmk) await money.getByLabel(say('Amount (MMK)', 'ငွေပမာဏ (ကျပ်)')).fill(String(mmk));
    if (undo) await money.locator('select').nth(1).selectOption(undo);
    if (note) await money.getByLabel(say('Reason', 'အကြောင်းရင်း')).fill(note);
    const done = seller.waitForResponse(r => r.url().endsWith('/settlement') && r.request().method() === 'POST');
    await activate(seller, button(money, say('Save entry', 'သိမ်းရန်')));
    assert.equal((await done).status(), 200);
    await paying.getByText(owed(remaining)).waitFor();
    assert.equal(await paying.getByText(new RegExp('^' + reference)).count(), 1);
  };
  await entry('payment', 'KBZ-1', { mmk: 1000000 }, total - 1000000);
  await entry('payment', 'KBZ-1', { mmk: 1000000 }, total - 1000000);
  await entry('credit', 'CR-1', { mmk: 50000, note: 'Short weight agreed' }, total - 1050000);
  await entry('payment', 'KBZ-2', { mmk: 900000 }, total - 1950000);
  await entry('reversal', 'FIX-2', { undo: 'KBZ-2', note: 'Wrong farmer' }, total - 1050000);
  const history = await paying.innerText();
  for (const reference of ['KBZ-1', 'CR-1', 'KBZ-2', 'FIX-2']) assert(history.includes(reference), history);
  await call(grower, 'POST', `/offers/${second.id}/paid`, { paid_on: iso(0) });
  await seller.reload();
  await sellerView(seller, 2);
  const marked = say('Marked as paid, but the received money is not fully recorded.', 'ငွေရပြီဟု မှတ်ထားသော်လည်း ငွေလက်ခံမှတ်တမ်း မပြည့်စုံပါ။');
  await paying.getByText(marked).waitFor();
  await paying.getByText(owed(total - 1050000)).waitFor();
  await shot(seller, 'balance', paying.getByText(owed(total - 1050000)));
  await buyer.reload();
  await openOrder(0);
  await chosen.getByText(owed(total - 1050000)).waitFor();
  await chosen.getByText(marked).waitFor();
  await shot(buyer, 'balance', chosen.getByText(owed(total - 1050000)));

  const bagged = await call(bao, 'POST', '/preorders', { produce: 'rice', form: 'milled', qty_kg: 500, needed_by: iso(21), ...PLACE });
  const refused = await offered(bagged.id, milled.id, 500);
  await call(bao, 'POST', `/preorders/${bagged.id}/offers/${refused.id}/select`, {});
  await buyer.reload();
  await openOrder(0);
  const none = buyer.locator('.aq-fm-mk-candidate');
  await activate(buyer, button(none, t('farmMap.buyer.confirm')));
  await none.locator('.aq-fm-mk-delivery input').nth(1).fill('500');
  await none.locator('.aq-fm-mk-delivery input').nth(2).fill('Mould');
  await activate(buyer, button(none, t('farmMap.buyer.saveDelivery')));
  await none.locator('.aq-fm-facts').first().waitFor();
  await none.getByText('0 kg', { exact: true }).or(none.getByText(n(0) + ' kg', { exact: true })).first().waitFor();
  const zero = (await call(bao, 'GET', `/preorders/${bagged.id}/offers`))[0];
  assert.equal(zero.landed.low, null);
  assert.equal(zero.settlement.owed_mmk, 0);
  await shot(buyer, 'zero-accepted', none);

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ surface, lang, range: [risk.landed_low, risk.landed_high], ceiling: 1035, accepted_kg: 4750, outstanding_mmk: total - 1050000 }));
} catch (error) {
  console.error(errors);
  for (const [i, page] of pages.entries()) {
    console.error((await page.locator('body').innerText().catch(() => '')).slice(-900));
    await capture(page, [surface, lang, 'trade-failure', i].join('-')).catch(() => {});
  }
  throw error;
} finally {
  for (const page of pages) await page.close();
  await browser.close();
}
