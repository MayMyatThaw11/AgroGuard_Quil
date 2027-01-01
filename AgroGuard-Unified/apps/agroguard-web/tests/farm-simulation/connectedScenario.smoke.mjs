import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = new URL(process.env.AQ_URL || 'http://localhost:5173/farmsim/');
assert(['localhost', '127.0.0.1'].includes(url.hostname));
assert(process.env.AQ_USER && process.env.AQ_PASS, 'Provide the local test login');
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 876, height: 686 } });
const errors = [],
  writes = [];
page.setDefaultTimeout(12000);
const button = (name) => page.getByRole('button', { name, exact: true });
const nav = async (name) => {
  const tab = page.getByRole('tab', { name: new RegExp('^' + name) });
  if (!(await tab.isVisible())) await page.locator('[aria-controls=aq-rail-more]').click();
  await tab.click();
};
const shot = (name) => page.screenshot({ path: join(process.env.AQ_EVIDENCE || tmpdir(), 'aq-connected-' + name + '.png') });
page.on('pageerror', (err) => errors.push(err.message));
page.on('request', (r) => {
  const path = new URL(r.url()).pathname;
  if (path.startsWith('/api/v1/agriquill/') && !['GET', 'OPTIONS', 'HEAD'].includes(r.method()))
    writes.push(path);
});
try {
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.locator('#si-name').fill(process.env.AQ_USER);
  await page.locator('#si-code').fill(process.env.AQ_PASS);
  await page.locator('.si-submit').click();
  await button('Account').click();
  const account = page.getByRole('dialog',{name:'Account'});
  await account.waitFor();
  assert.equal((await account.locator('strong').innerText()).toLowerCase(),process.env.AQ_USER.trim().toLowerCase());
  await page.keyboard.press('Escape');
  await account.waitFor({state:'hidden'});
  await nav('Alerts');
  await button('Try Maubin paddy').click();
  await button('Inspect sensor').click();
  await button('Restore with a new reading').click();
  await button('Acknowledge alert').click();
  await button('Rehearse response').click();
  await button('Compare three days').click();
  await button('Record simulation · Hold').click();
  await button('Advance to next day').click();
  const followUp = page.locator('.aq-follow-up:visible');
  assert.deepEqual(await followUp.locator('dd').allTextContents(), ['-17 cm', '-14 cm', '+3 cm']);
  await shot('water');
  await page.locator('.aq-case-body').getByRole('button', { name: 'Regional records' }).click();
  await button('Preview rice assumption').waitFor();
  assert.match(await page.locator('.aq-regional article').first().innerText(), /4\.88 t\/ha/);
  const yieldPanel = page.locator('.aq-regional article').first();
  assert.match(await yieldPanel.innerText(), /Change since 2023-2024/);
  assert.match(await yieldPanel.innerText(), /\+0\.26 t\/ha/);
  const regionalTab = page.locator('.aq-case nav [aria-pressed="true"]');
  assert.equal(await regionalTab.evaluate(el => getComputedStyle(el).boxShadow), 'none');
  assert(await yieldPanel.evaluate(el => {
    const style = getComputedStyle(el);
    return style.borderLeftWidth === style.borderRightWidth && style.borderLeftColor === style.borderRightColor;
  }));
  await shot('records');
  const sourceSummary = yieldPanel.locator('summary');
  await sourceSummary.focus();
  await page.keyboard.press('Enter');
  assert.match(await yieldPanel.innerText(), /2023-2024 → 2024-2025/);
  await page.keyboard.press('Enter');
  await sourceSummary.blur();
  for (const width of [1440, 375, 876]) {
    await page.setViewportSize({width, height: width === 375 ? 812 : 768});
    assert(await yieldPanel.evaluate(el => el.scrollWidth <= el.clientWidth));
    if (width === 375) await yieldPanel.scrollIntoViewIfNeeded();
    await shot('records-' + width);
  }
  await button('Preview rice assumption').click();
  const form = page.locator('.aq-hybrid');
  const fill = (name, value) => form.getByLabel(name).fill(value);
  for (const [name, value] of Object.entries({
    Start: '2027-01-01',
    End: '2027-06-30',
    'Usable after exclusions': '1',
    'Days per rice cycle': '120',
    'Aggregate paddy': '4',
    Species: 'Example fish',
    'Dedicated land': '0.1',
    'Days per cycle': '100',
    'Count per cycle': '100',
    Survival: '80',
    'Weight each': '0.5',
  }))
    await fill(name, value);
  await button('Apply to both options').click();
  const appliedResponse=page.waitForResponse(r=>r.url().endsWith('/simulations/compare'));
  await button('Compare scenarios').click();
  const applied=await (await appliedResponse).json();
  assert.equal(applied.simulated,true);
  assert.equal(applied.benchmark.benchmark_id,'Ayeyarwady/paddy/2024-2025/unspecified');
  assert.equal(applied.yield_t_ha,applied.benchmark.yield_tonnes_per_ha);
  assert.equal(applied.inputs.independent_yield,4);
  assert.equal(applied.mixed.margin_mmk,null);
  assert.equal(applied.yield_basis.source,'regional_record');
  const yieldSource=form.locator('[data-yield-source]');
  assert.match(await yieldSource.innerText(),/regional record, not this field · 2024-2025/);
  await shot('yield-source');
  await fill('Aggregate paddy', '4.1');
  await button('Undo to 4 t/ha').click();
  assert.equal(await form.getByLabel('Aggregate paddy').inputValue(), '4');
  await button('Compare scenarios').click();
  const result = await form.getByRole('status').innerText();
  assert.match(result, /3\.6 t/);
  assert.match(result, /entered by you, not measured/);
  const exported=await form.locator('a[download]').getAttribute('href');
  assert.equal(JSON.parse(decodeURIComponent(exported.slice(exported.indexOf(',')+1))).yield_basis.source,'entered');
  assert.match(result, /40 kg/);
  assert.match(result, /—/);
  await nav('Checks');
  await button('Replay evidence').click();
  await page.getByText(/Next day · Preset reading/).waitFor();
  const cdp = await page.context().newCDPSession(page);
  const retainedBytes = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize;
  };
  for (const width of [1440, 876, 375]) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 768 });
    for (const dest of ['Crop tools', 'Drafts', 'Alerts', 'Checks', 'Records', 'Work plans']) {
      await nav(dest);
      await page.locator('.aq-case summary').filter({ hasText: 'AQ-MM-0001-F01' }).waitFor();
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        dest + ' overflow',
      );
    }
    await shot('hybrid-' + width);
    const before = await retainedBytes();
    const observer = await page.evaluateHandle(() => {
      const durations = [];
      const watcher = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) durations.push(entry.duration);
      });
      watcher.observe({ type: 'longtask' });
      return { durations, watcher };
    });
    const times = [];
    for (let i = 0; i < 40; i++) {
      const start = performance.now();
      await nav(i % 2 ? 'Work plans' : 'Alerts');
      await page
        .locator(i % 2 ? '.aq-hybrid:visible' : '.aq-case-body .wb-proposal:visible')
        .first()
        .waitFor();
      times.push(performance.now() - start);
    }
    const longTasks = await observer.evaluate(({ durations, watcher }) => {
      const remaining = watcher.takeRecords().map(entry => entry.duration);
      watcher.disconnect();
      return durations.concat(remaining);
    });
    await observer.dispose();
    const after = await retainedBytes();
    console.log('Warm switches', width, {
      switches: times.length,
      p95Ms: Math.round(times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1]),
      longTasks: longTasks.length,
      longestTaskMs: Math.max(0, ...longTasks),
      heapChangeKiB: Math.round((after - before) / 1024),
    });
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  const workflows = page.getByRole('tab', { name: /^Work plans/ });
  await workflows.focus();
  await page.keyboard.press('ArrowDown');
  assert.equal((await page.locator(':focus').textContent()).trim(), 'Checks');
  await page.keyboard.press('ArrowUp');
  assert.equal((await page.locator(':focus').textContent()).trim(), 'Work plans');
  const sources = button('Data sources');
  await sources.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('region', {name:'Data sources'}).waitFor();
  await page.keyboard.press('Escape');
  assert(await sources.evaluate(el=>document.activeElement===el));
  await button('Calendar').click();
  const scrubber = page.getByLabel('Simulation day scrubber');
  await scrubber.focus();
  await page.keyboard.press('End');
  await page.locator('.season-calendar-selected-day[data-date="2026-09-28"]').waitFor();
  await page.keyboard.press('Home');
  await page.locator('.season-calendar-selected-day[data-date="2026-06-01"]').waitFor();
  await button('Fleet').click();
  await shot('fleet');
  await button('Calendar').click();
  let finishRun;
  const heldRun = new Promise(resolve=>{finishRun=resolve});
  const runUrl = '**/agriquill/sim/run';
  await page.route(runUrl, async r=>{
    await heldRun;
    await r.fulfill({json:{task_id:'old-field',status:'accepted'}});
  });
  const started = page.waitForRequest(runUrl);
  await button('Play timeline').click();
  const run = await started;
  const cancelled = page.waitForEvent('requestfailed', req=>req===run);
  await nav('Alerts');
  await page.getByText(/Next day · Preset reading/).waitFor();
  await page.locator('.aq-case summary').click();
  page.once('dialog', (dialog) => dialog.accept());
  await button('Try Shwebo · Field 2').click();
  await button('Inspect sensor').waitFor();
  finishRun();
  await cancelled;
  await page.unroute(runUrl);
  assert(run.failure(), 'Field switch should abort the old playback request');
  assert.equal(await page.getByText(/Next day · Preset reading/).count(), 0);
  await nav('Work plans');
  assert.equal(await form.getByLabel('Aggregate paddy').inputValue(), '');
  assert.equal(await form.getByText(/Preview assumption/).count(), 0);
  await button('Fleet').click();
  const selectors = page.locator('.aq-case-body select:visible');
  await selectors.nth(0).selectOption('all');
  await selectors.nth(1).selectOption('3');
  const transfer = page.getByLabel('Transfer per move (s)');
  await transfer.fill('3601');
  assert(await button('Apply and replay').isDisabled());
  await transfer.fill('12');
  await button('Apply and replay').click();
  await page.getByRole('button', { name: /Drone 3 ·/ }).click();
  await page.getByRole('button',{name:/Drone 3 ·/,pressed:true}).waitFor();
  await page.getByText(/User-assumed transfer per move.*12 seconds/).waitFor();
  await shot('three');
  await nav('Alerts');
  await page.locator('.aq-case summary').click();
  let denied = false;
  await page.route('**/agriquill/contracts', (r) =>
    r.fulfill({
      json: { contracts: [{ farm_id: 'smoke', valid: true, seed: false, scenario_access: true }] },
    }),
  );
  await page.route('**/agriquill/contracts/smoke', (r) =>
    denied
      ? r.fulfill({ status: 403, json: { detail: 'denied' } })
      : r.fulfill({
          json: {
            farm_id: 'smoke',
            is_valid: true,
            sha256: 'v1',
            contract: {
              farm: { name: 'Test' },
              parcels: [
                {
                  id: 'second',
                  crop_id: 'rice_lowland',
                  boundary: [
                    [17, 96],
                    [17.01, 96],
                    [17, 96.01],
                  ],
                },
              ],
            },
          },
        }),
  );
  await button('Load contract fields').click();
  page.once('dialog', (dialog) => dialog.accept());
  await button('smoke / second').click();
  await button('Field evidence').waitFor();
  denied = true;
  await nav('Work plans');
  await page.locator('.aq-case [role=alert]').waitFor();
  assert.equal(await form.count(), 0);
  assert.equal(await page.locator('.aq-case summary').innerText(), 'Choose a field');
  await page.locator('.aq-case summary').click();
  await button('Load contract fields').click();
  await page.getByText(/farms checked/).waitFor();
  denied=false;
  await button('Load contract fields').click();
  await button('smoke / second').waitFor();
  let release;
  const pending=new Promise(resolve=>{release=resolve});
  const contract='**/agriquill/contracts/smoke';
  await page.route(contract,async route=>{
    await pending;
    await route.fallback();
  });
  const loading=page.waitForRequest('**/agriquill/contracts/smoke');
  await button('smoke / second').click();
  await loading;
  await nav('Alerts');
  await page.locator('.aq-case summary').click();
  await button('Try Shwebo · Field 2').click();
  release();
  await button('Inspect sensor').waitFor();
  await page.route('**/agriquill/weather/now?*',route=>route.fulfill({status:503,json:{detail:'offline'}}));
  await nav('Crop tools');
  await page.getByLabel(/Manual scenario temperature/).fill('29');
  await button('Remove').click();
  await page.getByLabel(/Simulated area/).fill('1');
  await page.getByLabel(/Required water/).fill('10');
  await page.getByLabel(/Assumed retained rain/).fill('4');
  await page.getByText('60 m³',{exact:true}).waitFor();
  await page.getByText('Flood depth · simulation',{exact:true}).click();
  await page.getByLabel(/Assumed standing depth/).fill('5');
  await page.getByLabel(/Rise/).fill('-6');
  await page.getByText('0 cm',{exact:true}).waitFor();
  assert.match(await page.locator('.aq-case summary').innerText(),/AQ-MM-0062-F02/);
  await nav('Drafts');
  const source=page.getByLabel('Edit agricultural scenario source');
  const sample=await source.inputValue();
  assert.match(sample,/source: "AzollaBioCompost"/);
  const original=sample.replace('AzollaBioCompost','synthetic_urea');
  await source.fill(original);
  page.once('dialog',dialog=>dialog.dismiss());
  await button('Preview example fix').click();
  assert.equal(await source.inputValue(),original);
  page.once('dialog',dialog=>dialog.accept());
  await button('Preview example fix').click();
  assert.equal(await source.inputValue(),original.replace('synthetic_urea','AzollaBioCompost'));
  await page.evaluate(() => localStorage.setItem('agriquill.lang', 'my'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await nav('လုပ်ငန်းစဉ်များ');
  await page.locator('.aq-case > button').first().click();
  await form.waitFor();
  await page.getByRole('button', { name: 'ထွက်ရန်', exact: true }).waitFor();
  assert(await page.locator('.aq-rail').evaluate((el) => el.scrollWidth <= el.clientWidth));
  await shot('burmese');
  await nav('ဒေသနှင့် မှတ်တမ်းများ');
  const burmeseYield = page.locator('.aq-yield:visible').first();
  await burmeseYield.waitFor();
  await burmeseYield.scrollIntoViewIfNeeded();
  assert(await burmeseYield.evaluate(el => el.scrollWidth <= el.clientWidth));
  await shot('records-my');
  await nav('လုပ်ငန်းစဉ်များ');
  await button('ပြက္ခဒိန်').click();
  await page.getByRole('heading',{name:'စပါးရာသီ နမူနာပြက္ခဒိန်'}).waitFor();
  await page.setViewportSize({width:438,height:343});
  await page.locator('.aq-case nav').getByRole('button',{name:'စက်ပစ္စည်း'}).click();
  await page.getByRole('heading',{name:'စက်ပစ္စည်း အကြိုကြည့်ရန်'}).waitFor();
  await button('အကြိုကြည့်ရန်').click();
  await button('ပြင်ဆင်ပြီး').waitFor();
  await page.setViewportSize({width:375,height:812});
  const layout = await page.evaluate(async () => {
    const widths = [document.documentElement.scrollWidth];
    await document.fonts.ready;
    for (let i = 0; i < 4; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      widths.push(document.documentElement.scrollWidth);
    }
    const overflow = Array.from(document.querySelectorAll('body *'))
      .filter(el => el.getBoundingClientRect().right > innerWidth + 1)
      .slice(0, 6).map(el => [el.tagName, el.getAttribute('class'), Math.round(el.getBoundingClientRect().right)]);
    return { widths, overflow, viewport: innerWidth };
  });
  console.log('Burmese equipment resize', JSON.stringify(layout));
  assert.equal(layout.viewport, 375);
  assert(layout.widths.slice(-2).every(width => width <= layout.viewport), JSON.stringify(layout));
  await shot('equipment-my');
  await button('ထွက်ရန်').click();
  await page.locator('#si-name').waitFor();
  assert.equal(await form.count(),0);
  assert.deepEqual(errors, []);
  assert.equal(writes.filter(p=>p.endsWith('/sim/run')).length,1);
  assert(
    !writes.some((p) =>
      /actuat|decision|decide|ingest|watch|telemetry|harvest|lots|dispatch/.test(p),
    ),
    writes.join(','),
  );
  console.log('Connected replay, benchmark, undo, comparison and navigation passed', [
    ...new Set(writes),
  ]);
} catch (e) {
  await shot('failure');
  console.error(
    errors,
    writes,
    (
      await page
        .locator('main')
        .innerText({ timeout: 1000 })
        .catch(() => '')
    ).slice(-700),
  );
  throw e;
} finally {
  await browser.close();
}
