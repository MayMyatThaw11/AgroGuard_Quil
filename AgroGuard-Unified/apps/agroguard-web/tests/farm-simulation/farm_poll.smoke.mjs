import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const url = new URL(process.env.AQ_URL || 'http://127.0.0.1:5173/farmsim/');
assert(['localhost','127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:876,height:686}});
  const count=Number(process.env.AQ_POLL_FARMS??24);
  assert([24,48,96].includes(count));
  const farms = Array.from({length:count}, (_,i) => ({
    farm_id:'farm_poll_' + i,name:'Poll '+i,valid:true,seed:false,parcels:0,area_ha:0,herds:0,location:[20.63,96.06]
  }));
  let peak = 0, active = 0, start = 0, finish = 0;
  const seen = new Set();
  await page.route('**/agriquill/auth/me', r => r.fulfill({json:{name:null,roles:[],sign_in_required:false}}));
  await page.route('**/agriquill/contracts', r => r.fulfill({json:{contracts:farms}}));
  await page.route('**/contracts/farm_poll_*', async r => {
    start ||= performance.now();
    peak = Math.max(peak,++active);
    await new Promise(resolve => setTimeout(resolve,120));
    await r.fulfill({status:503,json:{detail:'Test outage'}});
    active--;
    seen.add(r.request().url());
    finish = performance.now();
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.locator('.aq-fm-left').waitFor({state:'attached',timeout:60000});
  for (let i=0; i<300 && seen.size<farms.length; i++) await page.waitForTimeout(100);
  console.log({farms:seen.size,peak,elapsedMs:Math.round(finish-start)});
  assert.equal(seen.size,farms.length);
  assert(peak <= 4, 'Map polling should keep at most four farm detail requests in flight');
} finally {
  await browser.close();
}
