import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture, openSurface } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
const lang = process.env.AQ_LANGUAGE || 'en';
const surface = process.env.AQ_SURFACE || 'P';
const HOMES = {
  farmer: ['Ann', 'a', '.field-step .is-primary'],
  manager: ['Mya', 'mya', '.field-step .is-primary'],
  buyer: ['Bao', 'buyer', 'select[name=division]'],
  it: ['May', 'review', '.aq-it-open'],
  inspector: ['Ira', 'inspector', 'main button'],
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  for (const [role, [user, code, main]] of Object.entries(HOMES)) {
    const page = await openSurface(browser, surface);
    page.setDefaultTimeout(30000);
    await page.route(/^https:\/\//, route => route.abort());
    await page.addInitScript(l => localStorage.setItem('agriquill.lang', l), lang);
    await page.goto(base.href);
    await page.locator('#si-name').fill(user);
    await page.locator('#si-code').fill('fixture-' + code);
    await page.locator('.si-submit').click();
    const action = page.locator(main).first();
    await action.waitFor();
    if (role === 'it') await page.locator('.aq-fm-boot').waitFor({ state: 'detached' });
    await capture(page, [surface, lang, 'home', role].join('-'));
    if (surface === 'Z') await action.evaluate(el => el.scrollIntoView({ block: 'center' }));
    assert(await action.evaluate(el => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }), `${role}: something covers the main action`);
    const box = await action.boundingBox();
    assert(box.y + box.height <= (await page.evaluate(() => innerHeight)), `${role}: the main action needs scrolling`);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${role}: page is wider than the screen`);
    const nameless = await page.evaluate(() => [...document.querySelectorAll('.aq-rail button, .field-home button, .aq-proc > header button')]
      .filter(el => el.checkVisibility() && !(el.innerText.trim() || el.getAttribute('aria-label'))).length);
    assert.equal(nameless, 0, `${role}: a button has no name`);
    if (role === 'farmer') {
      await action.click();
      await page.waitForFunction(() => document.activeElement?.matches('#paddy-F-01 ~ div input'));
    }
    console.log(JSON.stringify({ surface, lang, role, main: (await action.innerText()).trim().slice(0, 40) }));
    await page.close();
  }
} finally {
  await browser.close();
}
