import assert from 'node:assert/strict';
import { capture, openSurface, assertZoom, rotate, tabTo } from './fieldEvidence.mjs';
import { chromium } from 'playwright-core';

const url = (process.env.AQ_URL || 'http://127.0.0.1:15174/farmsim/') + '?story&farm=farm_b';
assert(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const surface of 'PTKZ') for (const lang of ['en', 'my']) {
    const touch = surface === 'P' || surface === 'T';
    const page = await openSurface(browser, surface);
    const screen = async (state) => {
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), state + ' overflow');
      await capture(page, [surface, lang, state].join('-'));
    };
    const activate = async (button) => {
      await button.waitFor();
      if (touch) return button.tap();
      await tabTo(page, button, 25);
      await page.keyboard.press('Enter');
    };
    const turn = async () => { if (surface === 'T') await rotate(page); };
    const privateRequests = [],
      errors = [];
    let attempts = 0;
    page.setDefaultTimeout(12000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((lang) => {
      localStorage.setItem('agriquill.lang', lang);
      localStorage.setItem('agriquill.accessCode', 'fixture-a');
      localStorage.setItem('agriquill.reporter', 'Ann');
    }, lang);
    await page.route('**/*', async (route) => {
      const path = new URL(route.request().url());
      if (path.origin !== new URL(url).origin) return route.abort();
      if (!path.pathname.startsWith('/api/')) return route.continue();
      if (path.pathname.endsWith('/auth/me')) {
        attempts++;
        if (attempts === 1) {
          await new Promise((resolve) => setTimeout(resolve, 2500));
          return route.fulfill({ status: 503, json: { detail: 'Synthetic outage' } });
        }
        if (attempts === 3) return route.fulfill({ status: 401, json: { detail: 'Expired' } });
        if (attempts >= 4) return route.fulfill({ json: {
          name: 'Ann', account: 'fixture', workspace: attempts === 4 ? 'farmer' : 'unassigned',
          roles: [], sign_in_required: true, farms: attempts === 4 ? ['farm_a', 'farm_b'] : [],
        } });
      } else privateRequests.push(path.pathname);
      return route.continue();
    });
    const elapsed = () => page.evaluate(() => Math.round(performance.now()));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page
      .getByRole('status')
      .getByText(lang === 'en' ? 'Opening your workspace…' : 'ဖွင့်နေပါသည်…', { exact: true })
      .or(
        page
          .locator('main[aria-busy=true]')
          .filter({ hasText: lang === 'en' ? 'Opening your workspace…' : 'ဖွင့်နေပါသည်…' })
      )
      .first()
      .waitFor();
    const progressMs = await elapsed();
    assert(progressMs < 2500);
    if (surface === 'Z') await assertZoom(page);
    await turn();
    await page.getByText(lang === 'en' ? 'Opening your workspace…' : 'ဖွင့်နေပါသည်…').first().waitFor();
    await screen('opening');
    await page.getByRole('alert').waitFor();
    assert.deepEqual(privateRequests, []);
    assert(!/farm_a|farm_b|F-01/.test(await page.locator('body').innerText()));
    await turn();
    await page.getByRole('alert').waitFor();
    await screen('outage');
    const start = await elapsed();
    await activate(page.getByRole('button', { name: lang === 'en' ? 'Retry' : 'ထပ်စမ်းပါ' }));
    await activate(page.getByRole('button', { name: /F-01/ }));
    await page.locator('input[min="-40"]').waitFor();
    const retryMs = (await elapsed()) - start;
    const depth = page.locator('input[min="-40"]');
    if (surface === 'T') {
      await depth.fill('7');
      await rotate(page);
      assert.equal(await depth.inputValue(), '7');
      assert(await depth.evaluate(el => el === document.activeElement));
    }
    await screen('field');
    assert.equal(attempts, 2);
    assert(!privateRequests.some((path) => path.includes('farm_b')));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#si-name').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('agriquill.fieldSession.v1')), null);
    assert.equal(attempts, 3);
    assert.equal(await page.locator('#si-code').inputValue(), '');
    if (surface === 'T') {
      await page.locator('#si-name').fill('Ann');
      await rotate(page);
      assert.equal(await page.locator('#si-name').inputValue(), 'Ann');
    }
    await screen('signin');
    const reads = privateRequests.length;
    await page.locator('.si-demo').click();
    await page.locator('#example-farm:focus').waitFor();
    await page.locator('#example-farm [role=button]').last().press('Enter');
    assert.equal(attempts, 3);
    assert.equal(privateRequests.length, reads);
    if (surface === 'P') await screen('demo');
    for (const state of ['conflict', 'unlinked']) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByText('FARM-ACCESS', {exact:true}).waitFor();
      assert(!/farm_a|farm_b|F-01/.test(await page.locator('body').innerText()));
      await turn();
      await page.getByText('FARM-ACCESS', {exact:true}).waitFor();
      await screen(state);
    }
    assert.equal(privateRequests.length, reads);
    assert.equal(attempts, 5);
    assert.deepEqual(errors, []);
    console.log(surface, lang, { progressMs, retryMs }, 'held, 503, retry, 401, conflict, unlinked');
    await page.close();
  }
} finally {
  await browser.close();
}
