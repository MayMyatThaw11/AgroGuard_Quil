import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { capture, openSurface, assertZoom, rotate, tabTo } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['127.0.0.1', 'localhost'].includes(base.hostname));
const surface = process.env.AQ_SURFACE || 'K';
const lang = process.env.AQ_LANGUAGE || 'en';
const my = lang === 'my';
const say = (en, burmese) => (my ? burmese : en);
const touch = ['P', 'T'].includes(surface);
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const page = await openSurface(browser, surface);
page.setDefaultTimeout(25000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.route(/^https:\/\//, route => route.abort());
await page.addInitScript(language => localStorage.setItem('agriquill.lang', language), lang);

const activate = async target => {
  if (touch) return target.tap();
  await tabTo(page, target, 160);
  await page.keyboard.press('Enter');
};
const desk = page.locator('.aq-admin');
const button = name => desk.getByRole('button', { name, exact: true });
const shot = async state => {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), state + ' page overflow');
  assert(await desk.evaluate(el => el.scrollWidth <= el.clientWidth), state + ' desk overflow');
  assert.equal(await desk.getByRole('alert').count(), 0, state + ' shows a problem');
  await capture(page, [surface, lang, 'admin', state].join('-'));
};
async function login(user, code) {
  await page.locator('#si-name').fill(user);
  await page.locator('#si-code').fill('fixture-' + code);
  await activate(page.locator('.si-submit'));
}

try {
  await page.goto(base.href);
  if (surface === 'Z') await assertZoom(page);
  await login('May', 'review');
  await activate(page.getByRole('button', { name: say('IT desk', 'IT လုပ်ငန်းခွင်'), exact: true }));

  const farmRow = desk.locator('.aq-admin-row').filter({ hasText: /farm_a|Synthetic plot/ }).first();
  await farmRow.waitFor();
  assert.equal(await desk.locator('.aq-admin-facts dd').first().innerText(), '2');
  await shot('farms');
  await activate(farmRow.getByRole('button'));
  await desk.locator('form select').selectOption('ayeyarwady');
  await desk.locator('form input').fill('Checked against the site visit record');
  await activate(button(say('Save region', 'သိမ်းရန်')));
  const region = desk.locator('details > summary').filter({ hasText: say('Ayeyarwady', 'ဧရာဝတီ') });
  await region.waitFor();
  assert.match(await region.innerText(), /· 1 /);
  if (surface === 'T') await rotate(page);
  await shot('region');

  const [file] = await Promise.all([
    page.waitForEvent('download'),
    activate(button(say('Export file', 'ဖိုင်ထုတ်ရန်'))),
  ]);
  const csv = await readFile(await file.path(), 'utf8');
  assert.match(csv, /farm_a/);
  assert.doesNotMatch(csv, /fixture-/);

  await activate(button(say('Recovery', 'ပြန်လည်ထူထောင်ရေး')));
  await desk.getByText(say('The market is switched off.', 'ဈေးကွက် ပိတ်ထားသည်။'), { exact: false }).waitFor();
  await desk.getByRole('heading', { name: say('Missing sensor reports', 'ပျောက်နေသော အာရုံခံ တိုင်းတာချက်များ') }).waitFor();
  await shot('recovery');
  await activate(button(say('Field cases', 'လယ်ကွင်း အမှုများ')));
  await desk.getByText(say('No cases yet', 'အမှု မရှိသေးပါ')).waitFor();
  await shot('cases');
  await activate(button(say('Harvest outlook', 'ရိတ်သိမ်းမှု')));
  await desk.locator('.aq-admin-head h2').waitFor();
  await page.waitForLoadState('networkidle');
  await shot('harvest');
  await activate(button(say('Official figures', 'တရားဝင် ကိန်းဂဏန်း')));
  await desk.getByText(say('No official figure has been imported', 'တရားဝင်ကိန်းဂဏန်း မထည့်သွင်းရသေးပါ')).first().waitFor();
  await shot('official');

  const report = new URL('/api/v1/agriquill/admin/report', base).href;
  const asked = code => page.request.get(report, { headers: { 'X-AgriQuill-Write-Token': 'fixture-' + code } });
  assert.equal((await asked('review')).status(), 200);
  for (const code of ['a', 'buyer', 'none']) assert.equal((await asked(code)).status(), 403, code);

  await activate(page.getByRole('button', { name: say('Farm map', 'စိုက်ခင်းမြေပုံ'), exact: true }).or(
    page.getByRole('tab', { name: say('Farm map', 'စိုက်ခင်းမြေပုံ'), exact: true })).first());
  await desk.waitFor({ state: 'detached' });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ surface, lang, farms: 2, region: 'ayeyarwady', refused: 3, errors }));
} catch (e) {
  console.error(errors);
  console.error((await page.locator('body').innerText()).slice(-900));
  await capture(page, [surface, lang, 'admin-failed'].join('-'));
  throw e;
} finally {
  await page.close();
  await browser.close();
}
