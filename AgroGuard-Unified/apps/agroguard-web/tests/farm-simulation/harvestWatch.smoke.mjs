import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

assert(process.env.AQ_USER && process.env.AQ_PASS, 'Use a local development login');
const browser = await chromium.launch({ channel:'chrome', args:['--enable-unsafe-swiftshader'] });
const p = await browser.newPage({viewport:{width:876,height:686}});
const errors = [];
p.on('pageerror', e => errors.push(e.message));
const shot = name => p.screenshot({path:join(tmpdir(), 'aq-watch-' + name + '.png')});
const watch = p.locator('.aq-watch');
const region = watch.locator('[data-harvest-region="Mandalay"]');
const id = 'farm_ayeyarwady_demo';
const today = new Date(Date.now() + 23400000).toISOString().slice(0,10);
let mode = 'seed';
const offsets = new Set();
try {
  await p.route('**/agriquill/contracts', r => r.fulfill({json:{contracts:[
    {farm_id:id, name:'Test', valid:true, seed:mode === 'seed', parcels:0, area_ha:0, herds:0, location:[20.63,96.06]}
  ]}}));
  await p.route('**/contracts/' + id, async r => {
    const json = await (await r.fetch()).json();
    json.contract.farm.location = [20.63,96.06];
    return r.fulfill({json});
  });
  await p.route('**/farms/*/lots?**', r => {
    const query = new URL(r.request().url()).searchParams;
    const offset = Number(query.get('offset'));
    if (query.get('limit') !== '100') return r.fulfill({json:{farm_id:id,lots:[],total:0,offset}});
    offsets.add(offset);
    if (mode === 'denied') return r.fulfill({status:403,json:{detail:'restricted'}});
    if (mode === 'partial' && offset) return r.fulfill({status:503,json:{}});
    const lots = Array.from({length:offset ? 1 : 100}, (_,n) => ({
      id:'lot-' + (n+offset), farm_id:id, harvested_on:today, flags:offset ? ['sample issue'] : [],
      moisture_now:n === 0 ? null : 12,
    }));
    return r.fulfill({json:{farm_id:id,total:101,limit:100,offset,lots}});
  });
  await p.route('**/api.open-meteo.com/v1/forecast?*forecast_hours=26*', r => {
    if (mode === 'seed') return r.abort();
    const query = new URL(r.request().url()).searchParams;
    const lats = query.get('latitude').split(',').map(Number);
    const lons = query.get('longitude').split(',').map(Number);
    assert.equal(lats.length,14);
    const time = Array.from({length:26}, (_,i) => (Math.floor(Date.now()/3600000)+i)*3600);
    return r.fulfill({json:lats.map((latitude,i) => ({
      latitude,longitude:lons[i],hourly_units:{time:'unixtime',precipitation:'mm'},
      hourly:{time,precipitation:time.map(()=>1)}
    }))});
  });
  await p.goto('http://127.0.0.1:5173/farmsim/',{waitUntil:'domcontentloaded'});
  await p.locator('#si-name').fill(process.env.AQ_USER);
  await p.locator('#si-code').fill(process.env.AQ_PASS);
  await p.locator('#si-code').press('Enter');
  const open = async () => {
    await p.locator('.aq-fm-left').waitFor({timeout:60000});
    await p.locator('.aq-fm-boot').waitFor({state:'hidden',timeout:60000});
    const reopen = p.locator('.aq-fm-left .aq-reopen');
    if (await reopen.isVisible()) await reopen.click();
    await p.locator('.aq-fm-panel-head [role=tab]').nth(2).click();
    await region.waitFor();
  };
  await open();
  await region.getByText('No eligible farm').waitFor();
  assert.equal(offsets.size,0);
  mode = 'mixed';
  const retry = watch.locator('header button');
  await retry.click();
  await region.locator('summary').click();
  assert.match(await region.innerText(),/lot-100 · sample issue/);
  assert.match(await region.innerText(),/99 with readings/);
  assert.deepEqual([...offsets],[0,100]);
  await region.getByText('24 mm').waitFor();
  await shot('mixed');
  await region.locator('button').click();
  await p.waitForTimeout(1600);
  const map = p.locator('.aq-fm-map canvas.maplibregl-canvas');
  const box = await map.boundingBox();
  await p.mouse.move(box.x + box.width / 2,box.y + box.height / 2);
  const tip = p.locator('.aq-watch-tip');
  await tip.waitFor({timeout:10000});
  assert.match(await tip.innerText(),/Mandalay/);
  assert.match(await tip.innerText(),/GDP impact unverified/);
  await shot('hover');
  await p.mouse.move(10,10);
  await tip.waitFor({state:'hidden'});
  await watch.getByRole('button',{name:'2015 floods'}).click();
  assert.match(await region.innerText(),/100,940\.2/);
  assert.match(await watch.locator('[data-harvest-region="Tanintharyi"]').innerText(),/No report/);
  await p.waitForTimeout(600);
  await p.mouse.move(box.x + box.width / 2,box.y + box.height / 2);
  await tip.waitFor();
  assert.match(await tip.innerText(),/100,940\.2/);
  await shot('history');
  await watch.getByRole('button',{name:/Myanmar/}).click();
  mode = 'partial';
  await retry.click();
  await region.getByText('Unavailable').waitFor();
  assert.equal(await watch.locator('summary').count(),0);
  mode = 'denied';
  await retry.click();
  await region.getByText('No access').waitFor();
  assert.doesNotMatch(await watch.textContent(),/lot-100|sample issue/);
  await region.getByText('24 mm').waitFor();
  mode = 'mixed';
  await p.evaluate(() => localStorage.setItem('agriquill.lang','my'));
  await p.reload({waitUntil:'domcontentloaded'});
  await open();
  await region.locator('summary').waitFor();
  for (const width of [876,375]) {
    await p.setViewportSize({width,height:686});
    await p.waitForTimeout(400);
    if (!await watch.isVisible()) await open();
    await region.locator('summary').waitFor();
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const node of [watch,p.locator('.aq-fm-panel-head'),p.locator('.aq-fm-panel-body')])
      assert(await node.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await shot('my-' + width);
  }
  assert.deepEqual(errors,[]);
  console.log('Harvest scope, mixed pages, outage, revocation and mobile checks passed');
} catch (e) {
  await shot('error');
  throw e;
} finally {
  await browser.close();
}
