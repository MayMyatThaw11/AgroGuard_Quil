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
await page.route('**/contracts/farm_a/weather', (route) => route.fulfill({ json: {
  provider: 'Synthetic', stale: false, time: '2027-01-01T01:00', missing: [], source: null,
  current: { weather_code: 95, rain: 12, precipitation: 12, cloud_cover: 100, wind_speed_10m: 12, wind_direction_10m: 90, wind_gusts_10m: 18, is_day: 1, visibility: 9000, temperature_2m: 27, relative_humidity_2m: 95 },
} }));
const moving = () => page.locator('.field-river').evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.animationName).length);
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
  assert.equal(await card.locator('.field-rain').count(), 0, 'today\'s rain was drawn on another day');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await card.locator('.field-wake').count(), 1, 'sliding a day did not row the boat');
  await capture(page, `${surface}-${my ? 'my' : 'en'}-flood-rowing`);
  await page.keyboard.press('Home');
  assert.match(await card.innerText(), my ? /ဖြစ်နိုင်ခြေ နည်းသည်/ : /Unlikely to reach watch mark/);
  await capture(page, `${surface}-${my ? 'my' : 'en'}-flood-today`);
  assert.match(await card.innerText(), my ? /မိုးကြိုး[\s\S]*12 m\/s/ : /Now: Thunderstorm, wind 12 m\/s · 01:00/);
  assert.equal(await card.locator('.field-rain').count(), 1);
  await card.scrollIntoViewIfNeeded();
  assert(await moving() > 6, 'the scene is still');
  for (const n of [1, 2, 3]) {
    await capture(page, `${surface}-${my ? 'my' : 'en'}-flood-storm-${n}`);
    await page.waitForTimeout(500);
  }
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  console.log('frames a second at 6x slower:', await page.evaluate(() => new Promise((done) => {
    const start = performance.now();
    let n = 0;
    const tick = () => (n++, performance.now() - start < 2000 ? requestAnimationFrame(tick) : done(Math.round(n / 2)));
    requestAnimationFrame(tick);
  })));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await moving(), 0, 'reduced motion still moves');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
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
