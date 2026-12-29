import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['localhost', '127.0.0.1'].includes(base.hostname));
const api = new URL('/api/v1/agriquill/', base);
const surface = process.env.AQ_SURFACE || 'P';
const lang = process.env.AQ_LANGUAGE || 'en';
const [width, height] = { P: [360, 800], T: [768, 1024], K: [1440, 900], Z: [640, 400] }[surface];
const touch = surface === 'P' || surface === 'T';
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({
  viewport: { width, height }, hasTouch: touch, deviceScaleFactor: surface === 'Z' ? 2 : 1,
});
const errors = [];
const sent = [];
const pid = title => 'review_farm_a_' + title;
const decision = title => '**/proposals/' + pid(title) + '/decision';
const list = page => page.locator('main li').filter({ hasText: 'Check the water gauge' });
const card = (page, title) => list(page).filter({ hasText: title });
const review = page => page.locator('section[role=alert]').filter({ hasText: /Mya|Tin/ });
async function activate(locator) {
  if (touch) return locator.tap();
  const page = locator.page();
  for (let i = 0; i < 45 && !(await locator.evaluate(el => el === document.activeElement)); i++)
    await page.keyboard.press('Tab');
  assert(await locator.evaluate(el => el.matches(':focus-visible')));
  await page.keyboard.press('Enter');
}
async function shot(page, name) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
  await capture(page, [surface, lang, name].join('-'));
}
async function queue(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('agriquill.fieldQueue.v2');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('entries');
      const entries = tx.objectStore('entries').getAll();
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        db.close();
        resolve(entries.result.map(r => [r.item.id, r.item.body.proposal_id, r.item.body.decision, !!r.issue]));
      };
    };
  }));
}
async function manager() {
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => {
    if (req.url().endsWith('/decision')) sent.push(req.postDataJSON().decision);
    if (/\/farm_b\/|FarmMapView|maplibre|\/App-|\/admin\//.test(req.url())) errors.push('wrong workspace');
  });
  await page.route(/^https:\/\//, route => route.abort());
  await page.addInitScript(language => {
    localStorage.setItem('agriquill.lang', language);
    localStorage.setItem('agriquill.reporter', 'Mya');
    localStorage.setItem('agriquill.accessCode', 'fixture-mya');
  }, lang);
  await page.goto(base.href, { waitUntil: 'domcontentloaded' });
  const nav = page.locator('nav button');
  await nav.nth(1).waitFor();
  await activate(nav.nth(1));
  await card(page, 'Canal').waitFor();
  assert.equal(await list(page).count(), 3);
  assert(!/Private|farm_b/.test(await page.locator('body').innerText()));
  return page;
}
async function dismiss(page, title, reviewer, local, recorded) {
  const notice = review(page);
  await notice.waitFor();
  const text = await notice.innerText();
  assert(text.includes(title) && text.includes(reviewer), text);
  if (lang === 'en') {
    assert(text.includes('Saved on this device · ' + local), text);
    assert(text.includes('Farm record · ' + recorded), text);
    assert(text.includes(local === recorded ? 'The decisions match.' : 'The decisions differ.'), text);
    assert.match(await page.locator('header [role=status]').innerText(), /Review needed/);
  }
  await notice.scrollIntoViewIfNeeded();
  await shot(page, title);
  const count = sent.length;
  await activate(notice.getByRole('button'));
  await notice.waitFor({ state: 'hidden' });
  assert.deepEqual(await queue(page), []);
  assert.equal(sent.length, count);
}

try {
  const first = await manager();
  const second = await manager();
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  let accepted;
  const started = new Promise(resolve => { accepted = resolve; });
  await first.route(decision('Canal'), async route => {
    const response = await route.fetch();
    accepted(response.status());
    await hold;
    await route.fulfill({ response });
  }, { times: 1 });
  const late = first.waitForResponse(decision('Canal'));
  await activate(card(first, 'Canal').getByRole('button').first());
  assert.equal(await Promise.race([started, first.waitForTimeout(14000).then(() => 0)]), 200);
  const [v1] = await queue(first);
  assert.deepEqual(v1.slice(1), [pid('Canal'), 'approved', false]);
  if (surface === 'T') await second.setViewportSize({ width: height, height: width });
  const conflict = second.waitForResponse(decision('Canal'));
  await activate(card(second, 'Canal').getByRole('button').last());
  assert.equal((await conflict).status(), 409);
  await review(second).waitFor();
  const [v2] = await queue(second);
  assert.notEqual(v1[0], v2[0]);
  assert.deepEqual(v2.slice(1), [pid('Canal'), 'rejected', true]);
  const refreshed = first.waitForResponse(r => r.url().includes('/proposals?farm_id=farm_a'));
  release();
  assert.equal((await late).status(), 200);
  await refreshed;
  assert.deepEqual(await queue(first), [v2]);
  await first.close();
  await second.reload({ waitUntil: 'domcontentloaded' });
  await review(second).waitFor();
  assert.deepEqual(await queue(second), [v2]);
  await dismiss(second, 'Canal', 'Mya', 'rejected', 'approved');
  await second.close();

  const page = await manager();
  let committed;
  await page.route(decision('Pump'), async route => {
    const response = await route.fetch();
    committed = await response.json();
    await route.abort('failed');
  }, { times: 1 });
  await activate(card(page, 'Pump').getByRole('button').last());
  await page.getByText(/Confirmation is still pending|အတည်ပြုချက် မရသေးပါ/).waitFor();
  assert.equal(committed.status, 'rejected');
  const [before] = await queue(page);
  const replay = page.waitForResponse(decision('Pump'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal((await replay).status(), 409);
  await review(page).waitFor();
  const [after] = await queue(page);
  assert.deepEqual(after, [...before.slice(0, 3), true]);
  await dismiss(page, 'Pump', 'Mya', 'rejected', 'rejected');
  await page.close();

  const last = await manager();
  const headers = { 'X-AgriQuill-Write-Token': 'fixture-tin' };
  const me = await (await context.request.get(new URL('auth/me', api).href, { headers })).json();
  assert.deepEqual(me.farms, ['farm_a']);
  headers['X-AgriQuill-Assignment'] = me.account + '@' + me.assignment_revision;
  const winner = await context.request.post(new URL('proposals/' + pid('Drain') + '/decision', api).href, {
    headers, data: { decision: 'rejected', decided_by: 'Tin' },
  });
  assert.equal(winner.status(), 200);
  await activate(card(last, 'Drain').getByRole('button').first());
  await dismiss(last, 'Drain', 'Tin', 'approved', 'rejected');
  const rows = await context.request.get(new URL('proposals?farm_id=farm_a', api).href, { headers });
  const stored = (await rows.json()).proposals.map(r => [r.proposal_id, r.status, r.decided_by]).sort();
  assert.deepEqual(stored, [
    [pid('Canal'), 'approved', 'Mya'], [pid('Drain'), 'rejected', 'Tin'], [pid('Pump'), 'rejected', 'Mya'],
  ]);
  assert.deepEqual(sent, ['approved', 'rejected', 'rejected', 'rejected', 'approved']);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ surface, lang, v1, v2, after, stored, sent }));
} finally {
  await browser.close();
}
