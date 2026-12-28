import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = (process.env.AQ_URL || 'http://127.0.0.1:15174/farmsim/') + '?story&farm=farm_b';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const lang of ['en', 'my']) {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, hasTouch: true });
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
    await page.getByRole('alert').waitFor();
    assert.deepEqual(privateRequests, []);
    assert(!/farm_a|farm_b|F-01/.test(await page.locator('body').innerText()));
    const start = await elapsed();
    await page.getByRole('button', { name: lang === 'en' ? 'Retry' : 'ထပ်စမ်းပါ' }).click();
    await page.getByRole('button', { name: /F-01/ }).click();
    await page.locator('input[min="-40"]').waitFor();
    const retryMs = (await elapsed()) - start;
    assert.equal(attempts, 2);
    assert(!privateRequests.some((path) => path.includes('farm_b')));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#si-name').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('agriquill.fieldSession.v1')), null);
    assert.equal(attempts, 3);
    assert.deepEqual(errors, []);
    console.log(lang, { progressMs, retryMs }, 'held session, 503, retry and 401 passed');
    await page.close();
  }
} finally {
  await browser.close();
}
