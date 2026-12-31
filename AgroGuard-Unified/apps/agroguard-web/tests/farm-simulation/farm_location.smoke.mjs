import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
assert(process.env.AQ_USER && process.env.AQ_PASS, 'Set AQ_USER and AQ_PASS to a local test login');
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const weather = new Set();
p.on('request', (r) => {
  if (r.url().includes('/weather/now?')) weather.add(new URL(r.url()).search);
});
p.on('pageerror', (e) => {
  errors.push(e.message);
  console.log('exception:', e.message);
});
const shot = async (name) => p.screenshot({ path: join(tmpdir(), 'aq-' + name + '.png') });
const search = p.locator('.aq-fm-search input:visible').first();
const fv = p.locator('.fv-workspace');
p.setDefaultTimeout(30000);
try {
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  const stalled = async route => {
    await waiting;
    await route.continue();
  };
  await p.route('**/agriquill/health',stalled);
  await p.route('**/agriquill/dsl/lint',stalled);
  await p.goto(process.env.AQ_URL || 'http://127.0.0.1:5173/farmsim/', { waitUntil: 'domcontentloaded' });
  await p.locator('#si-name').fill(process.env.AQ_USER);
  await p.locator('#si-code').fill(process.env.AQ_PASS);
  await p.locator('#si-code').press('Enter');
  await search.waitFor({ timeout: 45000 });
  await p.locator('.aq-health[data-tone=checking]').waitFor();
  await p.locator('.aq-status button[data-tone=pending]').waitFor();
  release();
  await p.locator('.aq-health[data-tone=valid]').waitFor();
  await p.locator('.aq-status button[data-tone=error]').waitFor();
  const open = async (name) => {
    await p.setViewportSize({ width: 1440, height: 900 });
    await search.fill(name);
    await p.locator('.aq-fm-results [role=option]').filter({ hasText: name }).first().click();
    await fv.waitFor();
    await p.setViewportSize({ width: 830, height: 686 });
    await p.locator('.fv-workspace[data-ready=true] canvas').first().waitFor({ timeout: 45000 });
    await p.waitForTimeout(900);
  };
  const rain = '**/api.open-meteo.com/v1/forecast?*forecast_hours=26*';
  await p.route(rain, r => r.abort());
  await p.locator('.aq-fm-boot').waitFor({state:'hidden', timeout:60000});
  await shot('layers');
  await p.getByRole('tab', {name:'Harvest',exact:true}).click();
  await p.locator('[data-harvest-region]').first().waitFor();
  assert.equal(await p.locator('[data-harvest-region]').count(),14);
  assert.equal(await p.locator('.aq-fm-mini').count(),0);
  await shot('harvest');
  await p.getByRole('tab', {name:/^Layers/}).click();
  await p.locator('.aq-fm-mini').waitFor();
  await p.unroute(rain);
  let firstWeather;
  let resume;
  const dropped = new Promise(resolve => { resume = resolve; });
  const delayed = async r => {
    const url = r.request().url();
    firstWeather ??= url;
    const old = firstWeather === url;
    if (old) await dropped;
    await r.fulfill({json:{provider:old ? 'Earlier fixture' : 'Current fixture',stale:false,
      time:new Date().toISOString(),timezone:'UTC',current:{temperature_2m:old ? 19 : 23}}});
  };
  await p.route('**/weather/now?**',delayed);
  await open('Taunggyi Tea Garden');
  const select = fv.locator('.fv-dock select');
  const field = (n) => 'AQ-MM-0121-F0' + n;
  const canvas = await fv.locator('canvas').first().elementHandle();
  const verify = async (n) => {
    await p.waitForFunction((id) => document.querySelector('.fv-dock select')?.value === id, field(n));
    assert(await canvas.evaluate((el) => el === document.querySelector('.fv-scene canvas')));
    assert.equal(await p.locator('vite-error-overlay').count(), 0);
    assert((await fv.innerText()).includes(field(n)));
  };
  assert.match(await fv.getAttribute('data-imagery'), /^\d+$/);
  const nextField = (await select.inputValue()) === field(2) ? 1 : 2;
  await select.selectOption(field(nextField));
  await verify(nextField);
  await fv.locator('.aq-fm-replica-weather small').filter({hasText:'Current fixture'}).waitFor();
  resume();
  await p.waitForTimeout(300);
  assert.doesNotMatch(await fv.locator('.aq-fm-replica-weather').innerText(),/Earlier fixture/);
  await p.unroute('**/weather/now?**',delayed);
  await select.selectOption(field(2));
  await verify(2);
  await shot('mapped');
  await p.mouse.click(514, 270);
  await verify(1);
  await shot('click');
  await fv.locator('.fv-outline polygon').nth(1).click();
  await verify(2);
  await select.focus();
  await select.press('ArrowUp');
  await verify(1);
  assert(await select.evaluate((e) => e === document.activeElement));
  for (const name of ['Forecasts', 'Market', 'Field']) {
    await fv.getByRole('button', { name, exact: true }).first().click();
    await select.selectOption(field(2));
    await verify(2);
    assert.equal(await fv.getByRole('button', { name, exact: true }).first().getAttribute('aria-pressed'), 'true');
    await select.selectOption(field(1));
    await verify(1);
  }
  const wx = fv.locator('.aq-fm-replica-weather');
  await wx.locator('small,button').first().waitFor();
  await wx.scrollIntoViewIfNeeded();
  await shot('weather');
  const flood = fv.locator('.aq-fm-replica-flood');
  await flood.locator('summary').first().click();
  if (await flood.locator('.fv-rise').count()) {
    await flood.locator('.fv-rise button').nth(1).click();
    assert.notEqual(await flood.locator('output').first().innerText(), '0.00 m');
    await shot('flood');
    await flood.locator('.fv-rise button').first().click();
  }
  await fv.locator('.fv-start').click();
  const fleet = fv.locator('.fv-fleet');
  await fleet.first().locator('select').first().selectOption('3');
  await fv.locator('.fv-flight small[role=status]').waitFor();
  await fleet.first().locator('button').click();
  const pilot = fleet.nth(1).getByText('D3');
  await pilot.focus();
  await pilot.press('Enter');
  assert.equal(await pilot.getAttribute('aria-pressed'), 'true');
  assert(await pilot.evaluate(el => document.activeElement === el));
  await fv.locator('.fv-flight input[type=checkbox]').first().check();
  await fleet.nth(1).locator('button').nth(3).click();
  await p.waitForFunction(() => Number(document.querySelector('.fv-play input').value) > 0);
  await shot('fleet');
  const progress = fv.locator('.fv-play input');
  await fv.locator('.fv-play button').first().click();
  const paused = await progress.inputValue();
  await p.waitForTimeout(400);
  assert.equal(await progress.inputValue(),paused);
  await fleet.nth(1).getByText('D1').click();
  const moving = await progress.inputValue();
  await p.waitForFunction(value => document.querySelector('.fv-play input').value !== value, moving);
  await fleet.nth(1).locator('button').last().click();
  await fleet.first().locator('button').click();
  await p.waitForFunction(() => document.querySelector('.fv-play input').value === '0');
  await select.selectOption(field(2));
  await verify(2);
  assert.equal(await fv.locator('.fv-start').getAttribute('aria-pressed'), 'false');
  await fv.getByRole('checkbox', { name: 'Farm boundaries' }).uncheck();
  assert.equal(await fv.locator('.fv-pin').count(), 0);
  await fv.getByRole('checkbox', { name: 'Farm boundaries' }).check();
  await fv.locator('.fv-terrain').click();
  await p.waitForTimeout(850);
  await verify(2);
  await shot('illustrated');
  await fv.locator('.fv-terrain').click();
  await verify(2);
  const tab = async (name) => {
    const target = p.getByRole('tab', { name: new RegExp('^' + name) });
    if (!(await target.isVisible())) await p.locator('[aria-controls=aq-rail-more]').click();
    await target.click();
  };
  for (const name of ['Drafts', 'Work plans', 'Alerts', 'Checks', 'Records']) {
    await tab(name);
    await p.waitForTimeout(450);
    if (name === 'Drafts') {
      for (const key of ['Control+b','Control+i']) {
        await p.keyboard.press(key);
        await p.keyboard.press(key);
      }
    }
    assert.equal(await fv.count(), 0);
    if (name === 'Checks') {
      await p.locator('.fv-models > summary').click();
      await p.locator('.fv-models details').first().waitFor();
    }
    await shot(name);
  }
  await tab('Farm map');
  await fv.waitFor({ timeout: 45000 });
  assert.equal(await select.inputValue(), field(2));
  await shot('restored');
  await fv.getByRole('button', { name: 'Minimize' }).click();
  await p.getByRole('button', { name: 'Data sources' }).click();
  await p.keyboard.press('Escape');
  await fv.locator('.fv-restore').click();
  await p.keyboard.press('Control+j');
  await p.getByRole('button', { name: 'Expand output' }).click();
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.wb-output').count(), 0);
  assert.equal(await fv.count(), 1);
  await p.keyboard.press('Control+j');
  assert.equal(await p.locator('.wb-output').getAttribute('data-expanded'), 'false');
  await p.keyboard.press('Control+j');
  assert(weather.size >= 2);
  await fv.getByRole('button', { name: 'Back to map' }).click();
  await open('Hinthada Seed Farm 1');
  await shot('mapped-osm');
  assert.match(await fv.innerText(), /518010103/);
  await fv.getByRole('button', { name: 'Back to map' }).click();
  await open('AQ-MM-0049');
  assert.equal(await select.locator('option').count(), 3);
  await shot('three');
  await fv.locator('.fv-terrain').click();
  await p.waitForTimeout(1100);
  await shot('three-art');
  await fv.getByRole('button', { name: 'Back to map' }).click();
  await p.route('**/World_Imagery/MapServer/tile/**', (r) => r.abort());
  await p.route('**/terrarium/**', (r) => r.abort());
  await p.route('**/weather/now?**', (r) => r.abort());
  await open('AQ-MM-0122');
  await fv.locator('.aq-fm-replica-weather button').first().waitFor();
  await p.unroute('**/weather/now?**');
  await fv.locator('.aq-fm-replica-weather button').first().click();
  assert.equal(await fv.getAttribute('data-imagery'), 'unavailable');
  await shot('offline');
  await fv.getByRole('button', { name: 'Back to map' }).click();
  await p.setViewportSize({ width: 1440, height: 900 });
  await search.fill('AQ-MM-0049');
  await p.locator('.aq-fm-results [role=option]').first().click();
  await fv.waitFor();
  await tab('Drafts');
  for (const width of [375, 830, 876, 1024, 1440]) {
    await p.setViewportSize({ width, height: 740 });
    for (const name of ['Work plans', 'Alerts', 'Checks', 'Records', 'Drafts']) {
      await tab(name);
      await p.waitForTimeout(350);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot(name + width);
    }
  }
  await p.getByRole('button',{name:'Sign out',exact:true}).click();
  await p.locator('#si-name').waitFor();
  assert.equal(await fv.count(),0);

  assert.deepEqual(errors, []);
} catch (e) {
  console.error(e, p.url());
  await shot('error');
  process.exitCode = 1;
} finally {
  await browser.close();
}
