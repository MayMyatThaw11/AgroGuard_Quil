import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { assertZoom, capture, openSurface, rotate, tabTo } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['localhost', '127.0.0.1'].includes(base.hostname));
const surface = process.env.AQ_SURFACE || 'K';
const lang = process.env.AQ_LANGUAGE || 'en';
const my = lang === 'my';
const touch = surface === 'P' || surface === 'T';
const narrow = surface === 'P' || surface === 'Z';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const DRAFT = 'agriquill.comparisonDrafts';
const API = '/api/v1/agriquill/';
const TABS = ['map', 'agents', 'agronomy', 'explorer', 'workflows', 'tests', 'knowledge'];
const word = (en, mm) => (my ? mm : en);
const errors = [];
const label = name => [surface, lang, name].join('-');
let current;

async function shot(page, name) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow');
  await capture(page, label(name));
}
async function activate(page, target) {
  await target.waitFor();
  if (touch) return target.tap();
  await tabTo(page, target, 250);
  await page.keyboard.press('Enter');
}
async function signIn(page, name = 'Lee', code = 'ops') {
  await page.locator('#si-name').waitFor();
  await page.locator('#si-name').fill(name);
  await page.locator('#si-code').fill('fixture-' + code);
  await activate(page, page.locator('.si-submit'));
}
async function open(prepare, name, code) {
  const page = current = await openSurface(browser, surface);
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https:\/\//, route => route.abort());
  await page.addInitScript(value => localStorage.setItem('agriquill.lang', value), lang);
  await prepare?.(page);
  await page.goto(base.href, { waitUntil: 'domcontentloaded' });
  if (surface === 'Z') await assertZoom(page);
  await signIn(page, name, code);
  return page;
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function nav(page, name) {
  const tabs = page.locator('aside [role=tab]');
  const target = tabs.nth(TABS.indexOf(name));
  await target.waitFor({ state: 'attached' });
  if (!(await target.isVisible())) await activate(page, page.locator('[aria-controls=aq-rail-more]'));
  if (touch) return target.tap();
  await tabTo(page, target.locator('xpath=ancestor::*[@role="tablist"]//*[@role="tab"][@tabindex="0"]'), 250);
  for (let n = 0; n < TABS.length && !(await target.evaluate(el => el === document.activeElement)); n++)
    await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
}
async function signOut(page) {
  await activate(page, button(page, word('Sign out', 'ထွက်ရန်')).first());
  await page.locator('#si-name').waitFor();
}
async function ready(page) {
  await page.locator('.aq-fm-map canvas.maplibregl-canvas').waitFor();
  await page.locator('.aq-fm-boot').waitFor({ state: 'hidden', timeout: 45000 });
}
async function details(page) {
  const reopen = page.locator('.aq-fm-right .aq-reopen');
  if (await reopen.isVisible()) await activate(page, reopen);
  await page.locator('.aq-fm-right .aq-panel').waitFor();
}
async function pick(page, id) {
  await page.locator('.aq-fm-search input:visible').first().fill(id);
  const option = page.locator('.aq-fm-results [role=option]').filter({ hasText: id }).first();
  await option.waitFor();
  if (touch) await option.tap();
  else await page.keyboard.press('Enter');
  await activate(page, button(page, word('Back to map', 'မြေပုံသို့')));
  await page.locator('.fv-workspace').waitFor({ state: 'detached' });
}
const farmShown = (page, id) => page.locator('[data-farm="' + id + '"]').first().waitFor({ state: 'attached' });
const parcelShown = page => page.locator('[data-farm]').first().getAttribute('data-parcel');
const menu = page => button(page, word('Farm & files', 'လယ်ယာနှင့် ဖိုင်'));
async function openMenu(page) {
  await activate(page, menu(page));
  return page.locator('[data-export-target]:visible');
}

async function market() {
  let answer = { status: 200, json: { enabled: false } };
  let hold = null;
  const calls = [];
  const page = await open(async p => {
    p.on('request', req => calls.push(new URL(req.url()).pathname));
    await p.route('**/market/enabled', async route => {
      await hold;
      await route.fulfill(answer);
    });
  });
  const gated = () => calls.filter(path => /\/market\/(?!enabled|benchmarks)/.test(path));
  const note = state => page.locator('[data-market-access="' + state + '"]:visible').first();
  const farm = async () => {
    await ready(page);
    await pick(page, 'AQ-MM-0049');
    await details(page);
  };
  await farm();
  await note('off').scrollIntoViewIfNeeded();
  await shot(page, 'market-off');
  const directions = page.locator('.aq-fm-right').getByRole('button', { name: word('Route to market', 'ဈေးသို့ လမ်းကြောင်း') });
  await activate(page, directions);
  await page.locator('.aq-fm-route-head').waitFor();
  await page.locator('.aq-fm-step').first().waitFor();
  await shot(page, 'market-off-directions');
  assert.deepEqual(gated(), []);
  const as = async who => {
    await page.evaluate(value => sessionStorage.setItem('aq-fm-view-as', value), who);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready(page);
  };
  await as('buyer');
  await note('off').waitFor();
  assert.equal(await page.locator('[data-ui-panel=buyer-shell]').count(), 0);
  await shot(page, 'market-off-buyer');
  await as('farmer');
  await note('off').waitFor();
  let release;
  hold = new Promise(resolve => { release = resolve; });
  await as('buyer');
  await note('checking').waitFor();
  await shot(page, 'market-checking');
  answer = { status: 503, json: { detail: 'Synthetic outage' } };
  release();
  await note('unavailable').waitFor();
  await shot(page, 'market-unavailable');
  assert.deepEqual(gated(), []);
  answer = { status: 200, json: { enabled: true } };
  const before = calls.length;
  await activate(page, note('unavailable').getByRole('button', { name: word('Check again', 'ထပ်စမ်းပါ') }));
  await page.locator('[data-ui-panel=buyer-shell]').waitFor();
  assert.equal(calls.slice(before).filter(path => path.endsWith('/market/enabled')).length, 1);
  await shot(page, 'market-on-buyer');
  await as('dev');
  await farm();
  assert.equal(await page.locator('[data-market-access]').count(), 0);
  await directions.scrollIntoViewIfNeeded();
  await shot(page, 'market-on');
  await signOut(page);
  await page.close();
}

async function sameFarm() {
  const page = await open();
  const agrees = async id => {
    await farmShown(page, id);
    await page.waitForFunction(() => document.querySelector('[data-farm]')?.getAttribute('data-parcel'));
    const parcel = await parcelShown(page);
    const summary = await page.locator('.aq-case summary').innerText();
    assert(summary.includes(parcel), summary);
    const target = await openMenu(page);
    const text = await target.innerText();
    assert(text.includes(id) && text.includes(parcel), text);
    await shot(page, 'export-' + id);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      activate(page, page.locator('button:visible').filter({ hasText: 'GeoJSON' })),
    ]);
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    const file = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    assert.equal(file.properties.farm_id, id);
    assert.equal(file.properties.parcel_id, parcel);
    return JSON.stringify(file.geometry.coordinates);
  };
  await ready(page);
  const rings = [];
  for (const id of ['AQ-MM-0049', 'AQ-MM-0010']) {
    await nav(page, 'map');
    await ready(page);
    await pick(page, id);
    await farmShown(page, id);
    const parcel = await parcelShown(page);
    const target = await openMenu(page);
    assert((await target.innerText()).includes(id));
    assert(await target.evaluate(node => {
      const box = node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }), 'the export menu is covered');
    await shot(page, 'map-export-' + id);
    await page.keyboard.press('Escape');
    await nav(page, 'workflows');
    rings.push(await agrees(id));
    assert.equal(await parcelShown(page), parcel);
  }
  assert.notEqual(rings[0], rings[1]);
  if (surface === 'T') await rotate(page);
  await nav(page, 'map');
  await farmShown(page, 'AQ-MM-0010');
  await ready(page);
  await farmShown(page, 'AQ-MM-0010');
  assert.equal(await page.locator('.fv-workspace').count(), 0, 'a closed 3D view stays closed');
  await nav(page, 'workflows');
  await agrees('AQ-MM-0010');
  await activate(page, page.locator('.aq-case summary'));
  await activate(page, button(page, word('Try Shwebo · Field 2', 'ရွှေဘို · လယ်ကွက် ၂')));
  await agrees('AQ-MM-0062');
  await nav(page, 'map');
  await ready(page);
  await farmShown(page, 'AQ-MM-0062');
  assert.equal(await parcelShown(page), 'AQ-MM-0062-F02');
  await nav(page, 'workflows');
  await agrees('AQ-MM-0062');
  await nav(page, 'map');
  await ready(page);
  await details(page);
  await activate(page, page.locator('.aq-fm-close:visible').first());
  await activate(page, page.locator('.aq-fm-near').filter({ hasText: /farm_a(?!y)/ }));
  await activate(page, button(page, word('Back to map', 'မြေပုံသို့')));
  await nav(page, 'workflows');
  await page.locator('.aq-case [role=alert]').filter({ hasText: 'farm_a' }).waitFor();
  await farmShown(page, 'farm_a');
  assert.equal(await parcelShown(page), '');
  const target = await openMenu(page);
  assert((await target.innerText()).includes('farm_a'));
  assert.equal(await page.locator('button:visible').filter({ hasText: 'GeoJSON' }).count(), 0);
  await page.keyboard.press('Escape');
  await shot(page, 'no-mapped-field');
  await signOut(page);
  await page.close();
}

async function slowList() {
  let release;
  let asked = 0;
  const hold = new Promise(resolve => { release = resolve; });
  const page = await open(p => p.route('**' + API + 'contracts', async route => {
    asked += 1;
    await hold;
    await route.continue().catch(() => {});
  }));
  await ready(page);
  await details(page);
  const panel = page.locator('.aq-fm-right');
  await panel.getByText(word('Loading your farms…', 'သင့်လယ်ယာများ ဖွင့်နေသည်…')).waitFor();
  assert.equal(await page.locator('[data-farm]').first().getAttribute('aria-busy'), 'true');
  assert.equal(await panel.getByText(word('No farm onboarded yet', 'စိုက်ခင်း မထည့်ရသေးပါ')).count(), 0);
  assert.equal(asked, 1, 'the header and the map share one farm list request');
  await shot(page, 'slow-list');
  await signOut(page);
  await signIn(page, 'Ann', 'a');
  await page.locator('.field-header').getByText('farm_a', { exact: true }).waitFor();
  release();
  await page.waitForTimeout(500);
  assert(!/farm_b/.test(await page.locator('body').innerText()));
  assert.equal(asked, 1, 'a farmer never asks for the farm list');
  await signOut(page);
  await signIn(page);
  await ready(page);
  await details(page);
  await page.locator('.aq-fm-near').filter({ hasText: 'farm_b' }).waitFor();
  await page.close();
}

async function brokenMap() {
  const page = await open(p => p.route(/FarmMapView-[^/]*\.js/, route => route.abort()));
  const failed = page.locator('[data-view-failed]');
  await failed.waitFor();
  await failed.getByRole('button', { name: /\(farm_a\)/ }).waitFor();
  await shot(page, 'map-chunk-blocked');
  await activate(page, failed.getByRole('button', { name: /\(farm_b\)/ }));
  await farmShown(page, 'farm_b');
  await failed.waitFor({ state: 'detached' });
  await shot(page, 'map-chunk-blocked-farm');
  await signOut(page);
  await page.close();
}

async function draft() {
  let sha = 'v1';
  const page = await open(async p => {
    await p.route('**' + API + 'contracts', route => route.fulfill({
      json: { contracts: [{ farm_id: 'own_farm', name: 'Own farm', location: null, parcels: 1, area_ha: 1, herds: 0, valid: true, seed: false, scenario_access: true }] },
    }));
    await p.route('**' + API + 'contracts/own_farm', route => route.fulfill({ json: {
      farm_id: 'own_farm', is_valid: true, sha256: sha,
      contract: { farm: { name: 'Own farm' }, parcels: [{ id: 'P-1', crop_id: 'rice_lowland', boundary: [[17, 96], [17.01, 96], [17, 96.01]] }] },
    } }));
  });
  const yieldBox = page.locator('.aq-hybrid:visible').getByLabel(word('Aggregate paddy', 'စုစုပေါင်းစပါး'));
  const status = state => page.locator('[data-draft-status="' + state + '"]:visible');
  const kept = () => page.evaluate(key => localStorage.getItem(key), DRAFT);
  const discard = word('Discard draft', 'မူကြမ်း ဖျက်ရန်');
  const chooseOwn = async () => {
    await activate(page, page.locator('.aq-case summary'));
    await activate(page, button(page, word('Load contract fields', 'စာချုပ်လယ်ကွက်များ')));
    await activate(page, button(page, 'own_farm / P-1'));
  };
  const type = async value => {
    if (!touch) await tabTo(page, yieldBox, 250);
    await yieldBox.fill(value);
    await page.getByText(word('Draft saved on this device only.', 'မူကြမ်းကို ဤဖုန်းတွင်သာ သိမ်းထားသည်။')).first().waitFor();
  };
  const returnTo = async state => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await nav(page, 'agents');
    await page.locator('[data-draft-offer]').waitFor();
    await shot(page, 'draft-offer-' + state);
    await activate(page, button(page, word('Open and review', 'ဖွင့်၍ စစ်ဆေးရန်')));
    await page.locator('[data-draft-offer]').waitFor({ state: 'detached' });
    await status(state).waitFor();
    assert.match(await status(state).innerText(), /4\.1/);
    assert.match(await status(state).innerText(), /own_farm \/ P-1/);
    await status(state).getByRole('button').first().scrollIntoViewIfNeeded();
    await shot(page, 'draft-' + state);
  };
  await nav(page, 'workflows');
  await chooseOwn();
  await type('4.1');
  if (surface === 'T') {
    await rotate(page);
    assert.equal(await yieldBox.inputValue(), '4.1');
  }
  await returnTo('same');
  await activate(page, status('same').getByRole('button', { name: word('Restore draft', 'မူကြမ်း ပြန်ဖွင့်ရန်') }));
  assert.equal(await yieldBox.inputValue(), '4.1');
  sha = 'v2';
  await returnTo('review');
  await status('review').getByRole('alert').waitFor();
  await activate(page, status('review').getByRole('button', { name: discard }));
  assert.equal(await yieldBox.inputValue(), '');
  assert.equal(await kept(), null);
  await type('4.1');
  assert(await kept());
  await signOut(page);
  assert.equal(await kept(), null);
  await signIn(page, 'May', 'review');
  await nav(page, 'workflows');
  await page.locator('.aq-case').waitFor();
  assert.equal(await page.locator('[data-draft-offer],[data-draft-status]').count(), 0);
  await page.close();
}

async function requests() {
  if (surface !== 'K' || lang !== 'en') return;
  const graph = {};
  for (const [role, name, code] of [['operations', 'Lee', 'ops'], ['it', 'May', 'review'], ['farmer', 'Ann', 'a'], ['buyer', 'Bao', 'buyer']]) {
    const seen = {};
    const page = await open(p => p.on('request', req => {
      const path = new URL(req.url()).pathname;
      if (path.startsWith(API)) {
        const key = req.method() + ' ' + path.slice(API.length);
        seen[key] = (seen[key] ?? 0) + 1;
      }
    }), name, code);
    if (role === 'operations' || role === 'it') await ready(page);
    else await page.locator(role === 'farmer' ? 'main li button' : 'select[name=division]').first().waitFor();
    await page.waitForTimeout(4000);
    graph[role] = seen;
    await page.close();
  }
  if (process.env.AQ_EVIDENCE) await writeFile(join(process.env.AQ_EVIDENCE, 'request-graph.json'), JSON.stringify(graph, null, 2) + '\n');
  const index = Object.fromEntries(Object.entries(graph).map(([role, seen]) => [role, seen['GET contracts'] ?? 0]));
  assert.deepEqual(index, { operations: 1, it: 1, farmer: 0, buyer: 0 });
  assert.deepEqual(Object.keys(graph.farmer).filter(path => path.includes('farm_b')), []);
}

try {
  const only = process.env.AQ_ONLY?.split(',');
  for (const step of [market, sameFarm, slowList, brokenMap, draft, requests]) {
    if (only && !only.includes(step.name)) continue;
    try {
      await step();
      console.log(surface, lang, step.name, 'passed');
    } catch (error) {
      if (current && !current.isClosed()) await capture(current, label(step.name + '-failure')).catch(() => {});
      throw error;
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await current?.close().catch(() => {});
  await browser.close();
}
