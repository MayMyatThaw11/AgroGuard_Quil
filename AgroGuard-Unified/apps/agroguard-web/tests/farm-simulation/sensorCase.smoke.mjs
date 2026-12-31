import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture, openSurface } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['127.0.0.1', 'localhost'].includes(base.hostname));
const surface = process.env.AQ_SURFACE || 'P';
const lang = process.env.AQ_LANGUAGE || 'en';
const say = (en, my) => (lang === 'my' ? my : en);
const DEVICE = 'farm_a-F-01-tube';
const ANSWER = 'Battery was flat, replaced it';
const errors = [];
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });

async function signIn(user, code) {
  const page = await openSurface(browser, surface);
  page.setDefaultTimeout(25000);
  page.on('pageerror', e => errors.push(user + ': ' + e.message));
  await page.route(/^https:\/\//, route => route.abort());
  await page.addInitScript(language => localStorage.setItem('agriquill.lang', language), lang);
  await page.goto(base.href);
  await page.locator('#si-name').fill(user);
  await page.locator('#si-code').fill('fixture-' + code);
  await page.locator('.si-submit').click();
  return page;
}
const people = {};
const pair = async step => {
  for (const [name, page] of Object.entries(people)) {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), step + ' ' + name + ' overflow');
    await capture(page, [surface, lang, 'sensor', step, name].join('-'));
  }
};
const button = (page, name) => page.getByRole('button', { name, exact: true });

try {
  people.it = await signIn('May', 'review');
  people.manager = await signIn('Mya', 'mya');
  people.farmer = await signIn('Ann', 'a');
  const { it, manager, farmer } = people;
  const desk = it.locator('.aq-admin');
  const strip = it.locator('.aq-it-strip');

  await strip.locator('[role=status]').filter({ hasText: /^2 / }).waitFor();
  await button(manager, say('Record', 'မှတ်တမ်း')).or(manager.getByRole('heading').first()).first().waitFor();
  assert.equal(await manager.locator('.aq-request').count(), 0);
  await pair('1-found');

  await button(it, say('Open IT desk', 'IT လုပ်ငန်းခွင် ဖွင့်ရန်')).click();
  const alert = desk.locator('.aq-admin-jobs > li').filter({ hasText: say('One sensor needs checking', 'အာရုံခံကိရိယာ တစ်ခု စစ်ရန်လိုသည်') });
  await alert.waitFor();
  assert.match(await alert.innerText(), /farm_a/);
  await it.waitForLoadState('networkidle');
  await pair('2-desk');
  await alert.getByRole('button').click();
  await button(desk, say('Open case and ask the farms', 'အမှုဖွင့်ပြီး လယ်ယာများကို အကြောင်းကြားရန်')).click();
  await desk.getByText(say('Case saved.', 'အမှုဖွင့်ပြီး လယ်ယာများကို အကြောင်းကြားပြီးပါပြီ'), { exact: false }).waitFor();

  await Promise.all([manager.reload(), farmer.reload()]);
  for (const page of [manager, farmer]) {
    const notice = page.locator('.aq-request');
    await notice.getByText(say('IT asks your farm to check', 'IT က စစ်ခိုင်းထားသည်')).waitFor();
    assert.match(await notice.innerText(), new RegExp(DEVICE));
  }
  assert.equal(await farmer.locator('.aq-request button').count(), 0);
  await pair('3-asked');

  await manager.locator('.aq-request button').click();
  await manager.getByRole('heading', { name: say('Waiting for your answer', 'သင့်အဖြေ လိုသည်များ') }).waitFor();
  await manager.getByLabel(say('What did you find?', 'ဘာတွေ့ခဲ့သလဲ')).fill(ANSWER);
  await pair('4-answering');
  await button(manager, say('Send answer to IT', 'IT ထံ အဖြေပို့ရန်')).click();
  await manager.getByRole('heading', { name: say('Waiting for your answer', 'သင့်အဖြေ လိုသည်များ') }).waitFor({ state: 'detached' });

  await button(desk, say('Needs attention', 'ဂရုစိုက်ရန်')).click();
  const reply = desk.locator('.aq-admin-jobs > li').filter({ hasText: say('The farm replied', 'လယ်ယာက ပြန်ဖြေပြီး') });
  await reply.waitFor();
  await it.waitForLoadState('networkidle');
  await pair('5-replied');
  await reply.getByRole('button').click();
  await desk.getByText(ANSWER, { exact: false }).first().waitFor();
  const close = button(desk, say('Check readings and close', 'တိုင်းတာချက်စစ်ပြီး ပိတ်ရန်'));
  await desk.getByLabel(say('What was done', 'မည်သို့ ဖြေရှင်းခဲ့သနည်း')).fill('Farm replaced the battery');
  await close.click();
  await desk.getByRole('status').or(desk.getByRole('alert')).first().waitFor();
  const board = async () => (await it.request.get(new URL('/api/v1/agriquill/admin/incidents', base).href, { headers: { 'X-AgriQuill-Write-Token': 'fixture-review' } })).json();
  assert.equal((await board()).cases[0].status, 'open', 'closed without a new sensor reading');
  await capture(it, [surface, lang, 'sensor', '6-refused', 'it'].join('-'));

  const now = new Date().toISOString();
  const sent = await it.request.post(new URL('/api/v1/agriquill/telemetry/ttn', base).href, {
    headers: { 'X-AgriQuill-Token': 'fixture-gateway' },
    data: { end_device_ids: { device_id: DEVICE }, received_at: now, uplink_message: { session_key_id: 'fixture', f_cnt: 1, received_at: now, decoded_payload: { water_depth_cm: -6 } } },
  });
  assert.equal(sent.status(), 200, await sent.text());
  if (await close.isDisabled()) await desk.getByLabel(say('What was done', 'မည်သို့ ဖြေရှင်းခဲ့သနည်း')).fill('Farm replaced the battery');
  await close.click();
  await desk.getByText(say('Case closed', 'အမှုပိတ်ပြီး')).first().waitFor();
  assert.equal((await board()).cases[0].status, 'resolved');
  assert.deepEqual((await board()).signals, []);
  await Promise.all([manager.reload(), farmer.reload()]);
  await manager.getByRole('heading').first().waitFor();
  await manager.waitForLoadState('networkidle');
  assert.equal(await manager.locator('.aq-request').count(), 0);
  await button(desk, say('Back to farm map', 'စိုက်ခင်းမြေပုံသို့ ပြန်ရန်')).click();
  await strip.locator('[role=status]').filter({ hasText: /^1 / }).waitFor();
  await pair('7-closed');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ surface, lang, asked: 1, answered: 1, refusedWithoutReading: true, closed: true, errors }));
} catch (e) {
  console.error(errors);
  for (const [name, page] of Object.entries(people)) {
    console.error(name, (await page.locator('body').innerText()).slice(0, 700));
    await capture(page, [surface, lang, 'sensor-failed', name].join('-'));
  }
  throw e;
} finally {
  await browser.close();
}
