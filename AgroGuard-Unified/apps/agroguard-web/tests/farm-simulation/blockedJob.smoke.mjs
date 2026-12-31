import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture } from './fieldEvidence.mjs';

const url = process.env.AQ_URL || 'http://127.0.0.1:15180/farmsim/';
const path = new URL('/api/v1/agriquill/contracts/farm_a/followups', url).href;
assert(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
const today = new Date().toISOString().slice(0, 10);
const PLAN = {
  farm_id: 'farm_a', status: 'OK', missing: [], local_now: today + 'T08:00:00',
  paddies: [{ id: 'F-01', device_id: 'farm_a-F-01-tube', now: 2, missing: [], source: 'MEASURED' }],
  tasks: [{
    id: 'task-1', agent: 'water', title: 'Pump water to F-01', detail: 'Synthetic job', day_offset: 0, date: today,
    priority: 'high', paddy_id: 'F-01', asset_id: null, actuation: null, requires_human_approval: false,
    blocked_reason: null, evidence: [], schedule: { status: 'scheduled', start: today + 'T09:00', end: today + 'T10:00' },
  }],
};

async function signIn(name, code) {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true });
  await context.addInitScript(() => localStorage.setItem('agriquill.lang', 'en'));
  await context.route(/\/contracts\/farm_a\/plan$/, route => route.fulfill({ json: PLAN }));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('#si-name').fill(name);
  await page.locator('#si-code').fill(code);
  await page.locator('.si-submit').click();
  return page;
}

try {
  const ann = await signIn('Ann', 'fixture-a');
  const report = ann.getByRole('button', { name: 'Could not do this' }).first();
  await report.waitFor();
  const sent = [];
  ann.on('request', r => { if (r.url() === path && r.method() === 'POST') sent.push(r.postDataJSON()); });
  let dropped = false;
  await ann.route(path, async route => {
    if (route.request().method() !== 'POST' || dropped) return route.continue();
    dropped = true;
    await route.fetch();
    await route.abort();
  });
  await report.click();
  await ann.getByRole('button', { name: 'No fuel' }).click();
  await ann.getByText('Not done · No fuel').first().waitFor();
  await capture(ann, 'blocked-waiting');
  await ann.reload();
  await ann.getByText('The manager has it. It stays open until it is solved.').first().waitFor({ timeout: 45000 });
  await capture(ann, 'blocked-sent');
  assert(sent.length >= 2 && new Set(sent.map(b => b.id)).size === 1, JSON.stringify(sent));

  const as = async code => {
    const context = await browser.newContext({ extraHTTPHeaders: { 'X-AgriQuill-Write-Token': code } });
    return context.request.get(path);
  };
  assert.equal((await as('fixture-b')).status(), 403);
  const rows = (await (await as('fixture-ops')).json()).followups;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].reason, 'no_fuel');
  assert.equal(rows[0].status, 'open');

  const mya = await signIn('Mya', 'fixture-mya');
  await mya.getByRole('button', { name: 'Manager', exact: true }).click();
  await mya.getByRole('heading', { name: 'Waiting for your answer' }).waitFor();
  const solve = mya.getByRole('button', { name: 'Mark as solved' });
  await solve.click();
  assert.equal((await (await as('fixture-ops')).json()).followups[0].status, 'open');
  await mya.getByLabel('What was done').fill('Fuel delivered, pump ran at 06:00');
  await capture(mya, 'blocked-manager');
  await solve.click();
  await mya.getByRole('heading', { name: 'Waiting for your answer' }).waitFor({ state: 'detached' });
  const [done] = (await (await as('fixture-ops')).json()).followups;
  assert.deepEqual([done.status, done.resolved_by, done.evidence], ['done', 'Mya', 'Fuel delivered, pump ran at 06:00']);
  await ann.reload();
  await report.waitFor();
  assert.equal(await ann.getByText('Not done · No fuel').count(), 0);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ followup: done.id, posts: sent.length, status: done.status }));
} catch (error) {
  for (const [i, page] of browser.contexts().flatMap(c => c.pages()).entries()) await capture(page, 'blocked-failure-' + i);
  throw error;
} finally {
  await browser.close();
}
