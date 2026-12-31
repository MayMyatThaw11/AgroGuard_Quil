import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture, openSurface } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['127.0.0.1', 'localhost'].includes(base.hostname));
const surface = process.env.AQ_SURFACE || 'P';
const my = process.env.AQ_LANGUAGE === 'my';
const say = (en, burmese) => (my ? burmese : en);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await openSurface(browser, surface);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.setDefaultTimeout(30000);
await page.addInitScript((lang) => localStorage.setItem('agriquill.lang', lang), my ? 'my' : 'en');
let mode = 'live';
let status = 0;
const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const flow = (i) => {
  const peak = { high: 108, watch: 72, worst: 400, low: 9 }[mode];
  const likely = Math.round(peak * (0.4 + 0.6 * Math.exp(-(((i - 9) / 6) ** 2))));
  return { date: iso(i), likely, could: Math.round(likely * 1.2) };
};
const parcel = (action) => ({ id: 'F-01', advice: { action, text: '' }, planting: null });
await page.route('**/contracts/farm_a/risk', async (route) => {
  if (mode === 'down') return route.fulfill({ status: 503, json: { detail: 'down' } });
  if (mode === 'live') {
    const response = await route.fetch();
    status = response.status();
    return route.fulfill({ response });
  }
  const warn = mode === 'high' || mode === 'watch' || mode === 'worst';
  return route.fulfill({ json: {
    farm_id: 'farm_a', level: warn && mode !== 'watch' ? 'high' : mode, flood_date: warn ? iso(5) : null, missing: [], ready,
    river: { watch_pct: 75, days: Array.from({ length: 30 }, (_, i) => flow(i)) },
    parcels: mode === 'worst' ? Array.from({ length: 14 }, (_, i) => ({ ...parcel(i % 2 ? 'harvest_early' : 'protect'), id: `Aleksandra-lower-paddy-${i}` })) : [parcel(warn ? 'protect' : 'none')],
  } });
});
let ready = null;
await page.route('**/contracts/farm_a/flood-ready', (route) => {
  ready = { ...route.request().postDataJSON(), by: 'Ann', at: new Date().toISOString() };
  return route.fulfill({ json: ready });
});
const card = page.locator('.field-flood');
const show = async (next) => {
  mode = next;
  await page.reload();
  await card.waitFor({ timeout: 60000 });
  assert.equal(await card.count(), 1);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${next} overflow`);
  await card.scrollIntoViewIfNeeded();
  await capture(page, `${surface}-${my ? 'my' : 'en'}-flood-${next}`);
  return card.innerText();
};
const aboveWork = async () => (await card.boundingBox()).y < (await page.getByRole('heading', { name: say('Paddies', 'လယ်ကွက်များ') }).boundingBox()).y;
try {
  await page.goto(base.href);
  await page.locator('#si-name').fill('Ann');
  await page.locator('#si-code').fill('fixture-a');
  await page.locator('.si-submit').click();
  await card.waitFor({ timeout: 60000 });
  assert.equal(status, 200, 'a farmer could not read their own farm');
  console.log('live:', (await card.innerText()).replace(/\n/g, ' | '));

  assert.match(await show('high'), my ? /မြင့်သည်[\s\S]*5 ရက်[\s\S]*ရေနုတ်မြောင်း/ : /High flood risk[\s\S]*5 days to get ready[\s\S]*Clear drains/);
  assert(await aboveWork(), 'a flood warning sat below the work list');
  const slider = card.getByRole('slider');
  assert.equal(await slider.inputValue(), '9');
  await slider.focus();
  assert.match(await card.innerText(), my ? /ကျော်ဖွယ်ရှိသည်/ : /Likely to pass the flood mark/);
  await page.keyboard.press('Home');
  assert.match(await card.innerText(), my ? /ဖြစ်နိုင်ခြေ နည်းသည်/ : /Unlikely to reach watch mark/);
  await capture(page, `${surface}-${my ? 'my' : 'en'}-flood-today`);
  await card.getByRole('checkbox').first().check();
  await card.getByText(say('The IT team can see your progress.', 'IT အဖွဲ့က သင့်ပြင်ဆင်မှုကို မြင်ရသည်။')).waitFor();
  await show('high');
  assert(await card.getByRole('checkbox').first().isChecked(), 'a tick was lost on reload');
  assert.match(await show('down'), my ? /မြင့်သည်[\s\S]*ဖုန်းတွင် သိမ်းထားသော/ : /High flood risk[\s\S]*Forecast saved on this phone/, 'a warning vanished with the signal');
  assert(await aboveWork());
  await capture(page, `${surface}-${my ? 'my' : 'en'}-flood-saved`);
  assert.match(await show('watch'), my ? /တက်နိုင်သည်/ : /The river may rise/);
  assert(await aboveWork());
  await show('worst');
  await show('low');
  assert.equal(await card.getByRole('checkbox').count(), 0);
  assert.equal(await aboveWork(), false);
  await page.evaluate(() => localStorage.removeItem('agriquill.floodOutlook.v1'));
  assert.match(await show('down'), my ? /မဆိုလိုပါ/ : /does not mean there is no danger/);
  assert.equal(await aboveWork(), false, 'a missing outlook pushed the work down');
  assert.deepEqual(errors, []);
} catch (error) {
  await capture(page, `${surface}-failure`);
  throw error;
} finally {
  await browser.close();
}
