import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture, openSurface } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['127.0.0.1', 'localhost'].includes(base.hostname));
const surface = process.env.AQ_SURFACE || 'P';
const lang = process.env.AQ_LANGUAGE || 'en';
const say = (en, my) => (lang === 'my' ? my : en);
const errors = [];
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });

async function signIn(user, code, size) {
  const page = await openSurface(browser, size);
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(user + ': ' + e.message));
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.addInitScript((language) => localStorage.setItem('agriquill.lang', language), lang);
  await page.goto(base.href);
  await page.locator('#si-name').fill(user);
  await page.locator('#si-code').fill('fixture-' + code);
  await page.locator('.si-submit').click();
  return page;
}
const people = {};
const pair = async (step) => {
  for (const [name, page] of Object.entries(people)) {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${step} ${name} overflow`);
    await capture(page, [surface, lang, 'flood', step, name].join('-'));
  }
};
const SEEN = say('The IT team can see your progress.', 'IT အဖွဲ့က သင့်ပြင်ဆင်မှုကို မြင်ရသည်။');

try {
  people.it = await signIn('May', 'review', surface);
  const { it } = people;
  await it.getByRole('button', { name: say('Open IT desk', 'IT လုပ်ငန်းခွင် ဖွင့်ရန်'), exact: true }).click();
  const desk = it.locator('.aq-admin');
  const row = desk.locator('[data-row="flood-farm_a"]');
  const look = async (text) => {
    await desk.getByRole('button', { name: say('Refresh', 'ပြန်ဖွင့်ရန်'), exact: true }).click();
    await row.filter({ hasText: text }).waitFor();
  };
  await row.filter({ hasText: say('has not opened the warning', 'မဖွင့်ရသေးပါ') }).waitFor();
  assert.match(await row.innerText(), /farm_a/);
  await desk.getByText(say('No flood outlook for', 'ရေကြီးနိုင်ခြေ မသိရသေးသော')).waitFor();
  await pair('1-not-opened');

  people.farmer = await signIn('Ann', 'a', 'P');
  const { farmer } = people;
  const card = farmer.locator('.field-flood');
  await card.getByText(SEEN).waitFor();
  await look(say('0 of 2 steps done', '0 ခု ပြီးသည်'));
  await card.getByRole('checkbox').first().check();
  await card.getByText(SEEN).waitFor();
  await look(say('1 of 2 steps done', '1 ခု ပြီးသည်'));
  await card.scrollIntoViewIfNeeded();
  await pair('2-one-step');

  await farmer.context().setOffline(true);
  await card.getByRole('checkbox').last().check();
  await card.getByText(say('It goes to the IT team', 'IT အဖွဲ့ထံ ပို့မည်')).waitFor();
  await look(say('1 of 2 steps done', '1 ခု ပြီးသည်'));
  await farmer.context().setOffline(false);
  await card.getByText(SEEN).waitFor();
  assert.equal(await card.locator('input[type=checkbox]:checked').count(), 2, 'a tick made offline was lost');
  await look(say('All 2 steps done', '2 ခုလုံး ပြီးသည်'));
  await pair('3-ready');
  assert.deepEqual(errors, []);
} catch (error) {
  for (const [name, page] of Object.entries(people)) await capture(page, `${surface}-${lang}-failure-${name}`).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
