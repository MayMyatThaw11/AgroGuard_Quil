import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture } from './fieldEvidence.mjs';

const url = new URL(process.env.AQ_URL);
assert(['localhost', '127.0.0.1'].includes(url.hostname));
const api = new URL('/api/v1/agriquill/', url);
const browser = await chromium.launch({ channel: 'chrome' });
const phone = await browser.newPage({ hasTouch: true, viewport: { width: 360, height: 800 } });
const admin = await browser.newContext();
const errors = [];
const sends = [];
const directory = new URL('admin/assignments/', api);
const headers = { 'X-AgriQuill-Write-Token': 'fixture-ops' };
phone.setDefaultTimeout(15000);
phone.on('pageerror', error => errors.push(error.message));
phone.on('request', request => {
  if (request.url().endsWith('/decision')) sends.push(request.url());
});
const login = async name => {
  await phone.locator('#si-name').fill(name);
  await phone.locator('#si-code').fill('fixture-' + name.toLowerCase());
  const me = phone.waitForResponse(r => r.url().endsWith('/auth/me') && r.ok());
  await phone.locator('.si-submit').tap();
  const identity = await (await me).json();
  assert.equal(identity.name, name);
  assert(identity.roles.includes('manager'));
  await phone.getByRole('button', { name: 'Manager', exact: true }).tap();
  return identity;
};
const change = async (account, revision, farm_id) => {
  const response = await admin.request.put(new URL(account, directory).href, {
    headers, data: { farm_id, expected_revision: revision, reason: 'Fixture transfer' },
  });
  assert.equal(response.status(), 200);
  assert.equal((await response.json()).revision, revision + 1);
};
const queued = () => phone.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open('agriquill.fieldQueue.v2');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result;
    const rows = db.transaction('entries').objectStore('entries').getAll();
    rows.onsuccess = () => {
      db.close();
      resolve(rows.result.map(r => [r.item.id, r.item.body.proposal_id, r.scope]));
    };
    rows.onerror = () => reject(rows.error);
  };
}));

try {
  await phone.route(/^https:\/\//, route => route.abort());
  await phone.goto(url.href, { waitUntil: 'domcontentloaded' });
  const mya = await login('Mya');
  const canal = phone.locator('main li').filter({ hasText: 'Canal' });
  await canal.waitFor();
  await phone.context().setOffline(true);
  await canal.getByRole('button', { name: 'Reject' }).tap();
  await phone.locator('header').getByText(/1 waiting/).waitFor();
  const saved = await queued();
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].slice(1), ['review_farm_a_Canal', JSON.stringify([mya.account, 'farm_a', 1])]);
  await capture(phone, 'reviewer-pending');
  await change(mya.account, 1, null);
  const people = await (await admin.request.get(new URL('admin/assignments', api).href, { headers })).json();
  const tin = people.accounts.find(r => r.name === 'Tin');
  await change(tin.account, tin.revision, 'farm_b');
  await phone.context().setOffline(false);
  await phone.locator('#si-name').waitFor();
  const switched = await login('Tin');
  assert.deepEqual(switched.farms, ['farm_b']);
  await phone.locator('main li').filter({ hasText: 'Private' }).waitFor();
  assert(!/farm_a|Mya|Canal|Pump|Drain|1 waiting|held for review/.test(await phone.locator('body').innerText()));
  assert.deepEqual(await queued(), saved);
  await capture(phone, 'reviewer-switched');
  await phone.getByRole('button', { name: 'Sign out' }).tap();
  await phone.locator('#si-name').waitFor();
  await change(mya.account, 2, 'farm_a');
  const restored = await login('Mya');
  assert.equal(restored.assignment_revision, 3);
  await canal.waitFor();
  await phone.getByText(/Earlier assignment entries held for review/).waitFor();
  await capture(phone, 'reviewer-restored');
  assert.deepEqual(await queued(), saved);
  const all = await (await admin.request.get(new URL('proposals', api).href, { headers })).json();
  assert.equal(all.proposals.length, 4);
  assert(all.proposals.every(p => p.status === 'proposed'));
  assert.deepEqual(errors, []);
  assert.deepEqual(sends, []);
  console.log(JSON.stringify({ queueId: saved[0][0], revisions: [1, 2, 3], sends, unchanged: 4 }));
} finally {
  await browser.close();
}
