import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['127.0.0.1', 'localhost'].includes(base.hostname));
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({viewport:{width:1440,height:900}});
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.setDefaultTimeout(30000);
await page.route(/^https:\/\//, route => route.abort());
async function login(user, code) {
  await page.locator('#si-name').fill(user);
  await page.locator('#si-code').fill('fixture-' + code);
  await page.locator('.si-submit').click();
}
try {
  await page.goto(base.href);
  await login('May','review');
  await page.locator('.aq-fm-map canvas.maplibregl-canvas').waitFor();
  await page.locator('.aq-fm-boot').waitFor({state:'hidden',timeout:45000});
  await capture(page,'it-map');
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
  if (await reopen.isVisible()) await reopen.click();
  const row = page.locator('.aq-fm-near').filter({hasText:'farm_b'});
  await row.scrollIntoViewIfNeeded();
  assert.match(await row.innerText(),/location not given/i);
  await capture(page,'it-unlocated');
  await row.click();
  await page.locator('.aq-fm-right h2').filter({hasText:'Synthetic plot'}).waitFor();
  assert.equal(await page.locator('.fv-workspace').count(),0);
  await capture(page,'it-details');
  await page.locator('.aq-fm-close').first().click();
  const search = page.locator('.aq-fm-search input:visible').first();
  await search.fill('Hinthada');
  const options = page.locator('.aq-fm-results [role=option]');
  await options.first().click();
  const canvas = page.locator('.aq-fm-map canvas.maplibregl-canvas');
  const status = page.locator('.aq-fm-status .aq-mono');
  const zoom = () => status.last().evaluate(el => Number(el.innerText.slice(2)));
  const waitZoom = value => page.waitForFunction(value => Array.from(document.querySelectorAll('.aq-fm-status .aq-mono')).some(el => /^z /.test(el.innerText) && Number(el.innerText.slice(2)) > value),value);
  await waitZoom(7);
  await page.waitForTimeout(2800);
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
  await capture(page,'it-town');
  await search.fill('AQ-MM-0049');
  await options.first().click();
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
  await capture(page,'it-inspect');
  await view.getByRole('button',{name:'Back to map'}).click();
  await view.waitFor({state:'detached'});
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.locator('#si-name').waitFor();
  const leaks = [];
  page.on('request',req => {
    if (/\/(contracts|sites|ledger)$|\/admin\/|\/contracts\/farm_b/.test(new URL(req.url()).pathname)) leaks.push(new URL(req.url()).pathname);
  });
  await login('Ann','a');
  for (const reload of [false,true]) {
    if (reload) await page.reload();
    await page.getByRole('button',{name:/F-01/}).waitFor();
    assert.equal(await page.locator('main h1').innerText(),'farm_a');
    assert.equal(await page.locator('.aq-farmmap,.fv-workspace,.aq-fm-near,option[value=farm_b]').count(),0);
  }
  assert.deepEqual(leaks,[]);
  await capture(page,'it-to-field');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({town:'Hinthada',initial,moved,before,after,parcel,location:null,farmer:'farm_a',leaks,errors}));
} catch(e) {
  console.error(errors);
  console.error((await page.locator('body').innerText()).slice(-700));
  await capture(page,'map-failed');
  throw e;
} finally {
  await browser.close();
}
