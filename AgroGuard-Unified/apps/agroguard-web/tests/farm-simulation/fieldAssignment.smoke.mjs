import assert from 'node:assert/strict';
import { capture } from './fieldEvidence.mjs';
import { chromium } from 'playwright-core';

const url = process.env.AQ_URL || 'http://127.0.0.1:15174/farmsim/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const errors = [];
const signIn = async (page, user, code) => {
  await page.locator('#si-name').fill(user);
  await page.locator('#si-code').fill('fixture-' + code);
  await page.locator('.si-submit').click();
};
const start = async () => {
  const page = await browser.newPage();
  page.setDefaultTimeout(24000);
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return page;
};
try {
  const it = await start();
  await signIn(it, 'Lee', 'ops');
  await it.getByRole('button', { name: 'Account', exact: true }).click();
  const dialog = it.getByRole('dialog', { name: 'Account' });
  await dialog.getByRole('button', { name: 'Manage farm access' }).click();
  await dialog.getByLabel('Farmer').selectOption({ label: 'Ann' });
  const farm = dialog.getByLabel('Farm ID');
  assert.equal(await farm.inputValue(), 'farm_a');
  const farmer = await start();
  const sent = [];
  farmer.on('request', (req) => {
    if (req.url().endsWith('/telemetry/readings')) sent.push(req.postDataJSON());
  });
  await signIn(farmer, 'Ann', 'a');
  await farmer.getByRole('button', { name: /F-01/ }).click();
  await farmer.context().setOffline(true);
  await farmer.locator('input[min="-40"]').fill('9');
  await farmer.locator('form button[type=submit]').click();
  await farmer.getByText(/1 waiting/).waitFor();
  const change = async (id, reason) => {
    await farm.fill(id);
    await dialog.getByLabel('Reason for change').fill(reason);
    const updated = it.waitForResponse(
      (r) => r.request().method() === 'PUT' && r.url().includes('/admin/assignments/')
    );
    await dialog.getByRole('button', { name: id ? 'Assign farm' : 'Revoke access' }).click();
    const result = await updated;
    assert.equal(result.status(), 200);
    await dialog.getByText('Assignment saved.').waitFor();
    return (await result.json()).revision;
  };
  const revoked = await change('', 'Temporary suspension');
  const restored = await change('farm_a', 'Restored after review');
  assert.equal(restored, revoked + 1);
  await dialog.locator('summary').click();
  await dialog
    .getByText(/Restored after review/)
    .first()
    .waitFor();
  await farmer.context().setOffline(false);
  await farmer.locator('#si-name').waitFor();
  assert.equal(sent.length, 0);
  await signIn(farmer, 'Ann', 'a');
  await farmer.getByText(/Earlier assignment entries held for review/).waitFor();
  await capture(it, 'it-revision');
  await capture(farmer, 'revoked-draft');
  await farmer.getByRole('button', { name: /F-01/ }).click();
  await farmer.locator('input[min="-40"]').fill('10');
  const accepted = farmer.waitForResponse((r) => r.url().endsWith('/telemetry/readings'));
  await farmer.locator('form button[type=submit]').click();
  const receipt = await (await accepted).json();
  assert.equal(receipt.assignment_revision, restored);
  assert.deepEqual(
    sent.map((r) => r.values.water_depth_cm),
    [10]
  );
  assert.deepEqual(errors, []);
  console.log('IT revoked and restored the same farm. Old 9 cm held. New 10 cm received under revision', restored, 'submission_id:', receipt.submission_id);
} finally {
  await browser.close();
}
