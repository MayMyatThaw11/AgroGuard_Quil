import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture, openSurface, assertZoom, rotate, tabTo } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['127.0.0.1', 'localhost'].includes(base.hostname));
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const surface = process.env.AQ_SURFACE || 'K';
const touch = ['P', 'T'].includes(surface);
const page = await openSurface(browser, surface);
const shot = async state => {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), state + ' overflow');
  await capture(page, surface + '-' + state);
};
const activate = async target => {
  if (touch) return target.tap();
  await tabTo(page, target, 160);
  await page.keyboard.press('Enter');
};
const turn = async () => { if (surface === 'T') await rotate(page); };
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.setDefaultTimeout(30000);
await page.route(/^https:\/\//, route => route.abort());
async function login(user, code) {
  await page.locator('#si-name').fill(user);
  await page.locator('#si-code').fill('fixture-' + code);
  await activate(page.locator('.si-submit'));
}
try {
  await page.goto(base.href);
  if (surface === 'Z') await assertZoom(page);
  await login('May','review');
  await page.locator('.aq-fm-map canvas.maplibregl-canvas').waitFor();
  await page.locator('.aq-fm-boot').waitFor({state:'hidden',timeout:45000});
  await shot('it-map');
  const api = new URL('/api/v1/agriquill/',base);
  const headers = {'X-AgriQuill-Write-Token':'fixture-review'};
  const rows = await page.request.get(new URL('proposals?farm_id=farm_a',api).href,{headers});
  assert.equal(rows.status(),200);
  const { proposals } = await rows.json();
  assert.equal(proposals.length,3);
  assert(proposals.every(p => p.farm_id === 'farm_a' && !('patched_text' in p)));
  const contract = await page.request.get(new URL('contracts/farm_b',api).href,{headers});
  assert.equal((await contract.json()).contract.farm.location,null);
  const reopen = page.locator('.aq-fm-right .aq-reopen');
  if (await reopen.isVisible()) await activate(reopen);
  const row = page.locator('.aq-fm-near').filter({hasText:'farm_b'});
  await row.scrollIntoViewIfNeeded();
  const directory = page.locator('.aq-fm-right');
  assert.match(await directory.innerText(), /At risk · Unknown \(3\/3\)/);
  assert.equal(await directory.getByText(/Add processing sites/).count(), 0);
  assert.match(await row.innerText(),/location not given/i);
  assert.match(await row.innerText(), /Parcels \(1\)/);
  await shot('it-unlocated');
  await activate(row);
  await page.locator('.aq-fm-right h2').filter({hasText:'Synthetic plot'}).waitFor();
  assert.equal(await page.locator('.fv-workspace').count(),0);
  await turn();
  await page.locator('.aq-fm-right h2').filter({hasText:'Synthetic plot'}).waitFor();
  await shot('it-details');
  await activate(page.locator('.aq-fm-close').first());
  const search = page.locator('.aq-fm-search input:visible').first();
  await search.fill('Hinthada');
  const options = page.locator('.aq-fm-results [role=option]');
  await options.first().waitFor();
  if (touch) await options.first().tap();
  else await page.keyboard.press('Enter');
  const canvas = page.locator('.aq-fm-map canvas.maplibregl-canvas');
  const status = page.locator('.aq-fm-status .aq-mono');
  const zoom = () => status.last().evaluate(el => Number(el.innerText.slice(2)));
  const waitZoom = value => page.waitForFunction(value => Array.from(document.querySelectorAll('.aq-fm-status .aq-mono')).some(el => /^z /.test(el.innerText) && Number(el.innerText.slice(2)) > value),value);
  await waitZoom(7);
  await page.waitForTimeout(2800);
  let moves = null;
  if (surface === 'K') {
    const coordinate = async () => {
      await canvas.hover({position:{x:630,y:360}});
      await canvas.hover({position:{x:650,y:360}});
      await page.waitForTimeout(300);
      return status.first().innerText();
    };
    const initial = await coordinate();
    await canvas.press('ArrowRight');
    await page.waitForTimeout(900);
    const moved = await coordinate();
    assert.notEqual(initial,moved);
    const before = await zoom();
    await page.locator('.aq-fm-zoom button').first().click();
    await waitZoom(before);
    const after = await zoom();
    moves = {initial, moved, before, after};
  }
  await turn();
  await waitZoom(7);
  await shot('it-town');
  await search.fill('AQ-MM-0049');
  await options.first().waitFor();
  if (touch) await options.first().tap();
  else await page.keyboard.press('Enter');
  const view = page.locator('.fv-workspace');
  await view.waitFor();
  const fields = view.locator('.fv-dock select');
  await fields.waitFor();
  assert.equal(await fields.locator('option').count(),3);
  const selected = await fields.inputValue();
  await fields.selectOption({index:selected === await fields.locator('option').first().getAttribute('value') ? 1 : 0});
  const parcel = await fields.inputValue();
  assert.notEqual(selected,parcel);
  await view.getByText(parcel,{exact:false}).first().waitFor({state:'attached'});
  await view.locator('[class*=scene] canvas').first().waitFor();
  await shot('it-inspect');
  await activate(view.getByRole('button',{name:'Back to map'}));
  await view.waitFor({state:'detached'});
  await activate(page.getByRole('button',{name:'Sign out',exact:true}));
  await page.locator('#si-name').waitFor();
  const leaks = [];
  page.on('request',req => {
    if (/\/(contracts|sites|ledger)$|\/admin\/|\/contracts\/farm_b/.test(new URL(req.url()).pathname)) leaks.push(new URL(req.url()).pathname);
  });
  await login('Ann','a');
  for (const reload of [false,true]) {
    if (reload) await page.reload();
    await page.locator('main h1 + p').filter({hasText:/^farm_a$/}).waitFor();
    await page.getByRole('button',{name:/F-01/}).waitFor();
    assert.equal(await page.locator('.aq-farmmap,.fv-workspace,.aq-fm-near,option[value=farm_b]').count(),0);
  }
  assert.deepEqual(leaks,[]);
  await shot('it-to-field');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({surface,town:'Hinthada',moves,parcel,location:null,farmer:'farm_a',leaks,errors}));
} catch(e) {
  console.error(errors);
  console.error((await page.locator('body').innerText()).slice(-700));
  await capture(page, surface + '-map-failed');
  throw e;
} finally {
  await page.close();
  await browser.close();
}
