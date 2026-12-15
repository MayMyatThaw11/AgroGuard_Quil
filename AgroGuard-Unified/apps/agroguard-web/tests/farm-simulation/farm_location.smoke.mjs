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
  await p.goto('http://127.0.0.1:5173/farmsim/', { waitUntil: 'domcontentloaded' });
  await p.locator('#si-name').fill(process.env.AQ_USER);
  await p.locator('#si-code').fill(process.env.AQ_PASS);
  await p.locator('#si-code').press('Enter');
  await search.waitFor({ timeout: 45000 });
  const open = async (name) => {
    await p.setViewportSize({ width: 1440, height: 900 });
    await search.fill(name);
    await p.locator('.aq-fm-results [role=option]').filter({ hasText: name }).first().click();
    await fv.waitFor();
    await p.setViewportSize({ width: 830, height: 686 });
    await p.locator('.fv-workspace[data-ready=true] canvas').first().waitFor({ timeout: 45000 });
    await p.waitForTimeout(900);
  };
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
  await fleet.first().locator('button').click();
  await fleet.nth(1).getByText('D3').click();
  await fv.locator('.fv-flight input[type=checkbox]').first().check();
  await fleet.nth(1).locator('button').nth(3).click();
  await p.waitForFunction(() => Number(document.querySelector('.fv-play input').value) > 0);
  await shot('fleet');
  await fleet.nth(1).locator('button').last().click();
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
  const tab = (name) => p.getByRole('tab', { name, exact: true }).click();
  for (const name of ['Explorer', 'Workflows', 'Agents', 'Tests', 'Knowledge']) {
    await tab(name);
    await p.waitForTimeout(450);
    assert.equal(await fv.count(), 0);
    if (name === 'Tests') {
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
  await tab('Explorer');
  for (const width of [375, 1024]) {
    await p.setViewportSize({ width, height: 740 });
    for (const name of ['Workflows', 'Agents', 'Tests', 'Knowledge', 'Explorer']) {
      await tab(name);
      await p.waitForTimeout(350);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot(name + width);
    }
  }
  await p.waitForTimeout(8100);

  assert.deepEqual(errors, []);
} catch (e) {
  console.error(e, p.url());
  await shot('error');
  process.exitCode = 1;
} finally {
  await browser.close();
}
