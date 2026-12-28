import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { capture } from './fieldEvidence.mjs';

const base = new URL(process.env.AQ_URL);
assert(['localhost', '127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({ channel: 'chrome' });
const profiles = [['P', 360, 800], ['K', 1440, 900], ['T', 768, 1024], ['Z', 640, 400]];
const orderPath = '/api/v1/agriquill/market/preorders';

async function exercise(surface, width, height, lang, order) {
  const touch = ['P', 'T'].includes(surface);
  const page = await browser.newPage({
    viewport: { width, height }, hasTouch: touch, deviceScaleFactor: surface === 'Z' ? 2 : 1,
  });
  const errors = [], requests = [];
  page.setDefaultTimeout(14000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => requests.push(new URL(req.url()).pathname));
  await page.route(/^https:\/\//, route => route.abort());
  await page.addInitScript(language => {
    localStorage.setItem('agriquill.lang', language);
    localStorage.setItem('agriquill.fieldRole', 'manager');
  }, lang);
  const shot = async state => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), state + ' overflow');
    await capture(page, [surface, lang, state].join('-'));
  };
  const activate = async target => {
    await target.waitFor();
    if (touch) return target.tap();
    for (let i = 0; i < 35 && !(await target.evaluate(el => el === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    assert(await target.evaluate(el => el.matches(':focus-visible')), 'keyboard target unreachable');
    await page.keyboard.press('Enter');
  };
  const login = async (name, token) => {
    await page.locator('#si-name').fill(name);
    await page.locator('#si-code').fill('fixture-' + token);
    await activate(page.locator('.si-submit'));
  };
  const logout = async () => {
    await activate(page.getByRole('button', { name: lang === 'en' ? 'Sign out' : 'ထွက်ရန်', exact: true }));
    await page.locator('#si-name').waitFor();
  };
  const plot = page.locator('main li').getByRole('button', { name: /F-01/ });
  await page.goto(new URL('?story&field&farm=farm_b', base).href, { waitUntil: 'domcontentloaded' });
  await login('Ann', 'a');
  await plot.waitFor();
  await page.getByRole('heading', { name: 'farm_a', exact: true }).waitFor();
  assert.equal(await page.locator('nav').count(), 0);
  await page.evaluate(async () => {
    const original = window.fetch;
    let count = 0;
    let release;
    const hold = new Promise(resolve => { release = resolve; });
    window.fetch = async function (...args) {
      if (!String(args[0]).endsWith('/auth/me')) return original.apply(this, args);
      if (++count === 1) {
        await hold;
        return Response.json({ detail: 'Expired' }, { status: 401 });
      }
      return original.apply(this, args);
    };
    const fresh = new Promise(resolve => {
      const intercepted = window.fetch;
      window.fetch = async function (...args) {
        const res = await intercepted.apply(this, args);
        if (String(args[0]).endsWith('/auth/me') && res.ok) resolve();
        return res;
      };
    });
    dispatchEvent(new Event('online'));
    dispatchEvent(new Event('online'));
    await fresh;
    release();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.fetch = original;
    if (count !== 2 || localStorage.getItem('agriquill.reporter') !== 'Ann') throw Error('late session overwrote owner');
  });
  await activate(plot);
  await page.locator('input[min="-40"]').waitFor();
  await shot('late-reply');
  await page.goto(new URL('?farm=farm_a&field', base).href, { waitUntil: 'domcontentloaded' });
  await plot.waitFor();
  assert(!requests.some(path => path.includes('/farm_b/') || /FarmMapView|maplibre|\/App-|\/admin\//.test(path)));
  await logout();
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.locator('#si-name').waitFor();
  assert.equal(await plot.count(), 0);
  assert(!/farm_a|farm_b/.test(await page.locator('body').innerText()));
  await shot('back');
  requests.length = 0;
  await login('Bao', 'buyer');
  const mine = async () => {
    const response = page.waitForResponse(r => r.url().endsWith(orderPath + '/mine'));
    await activate(page.getByRole('tab').nth(1));
    const result = await response;
    assert.equal(result.status(), 200);
    return result.json();
  };
  await page.getByRole('tab').nth(0).waitFor();
  const division = page.locator('select[name=division]');
  const initial = await division.inputValue();
  const other = await division.locator('option').evaluateAll((options, initial) =>
    options.find(o => o.value && o.value !== initial).value, initial);
  await division.selectOption(other);
  const selected = await page.locator('select[name=township]').inputValue();
  if (surface === 'T') {
    await page.setViewportSize({width: height, height: width});
    assert.equal(await page.locator('select[name=township]').inputValue(), selected);
  }
  const orders = await mine();
  const idx = orders.findIndex(row => row.id === order.id);
  assert(idx >= 0);
  const head = page.locator('.aq-fm-mk-order-head').nth(idx);
  await activate(head);
  assert.match(await head.innerText(), /4\.13 t|4,130 kg|၄\.၁၃|၄,၁၃၀/, 'exact order quantity');
  await shot('buyer-order');
  await logout();
  await login('Bea', 'buyer-2');
  await page.getByRole('tab').nth(0).waitFor();
  assert.equal(await division.inputValue(), initial);
  assert(!(await mine()).some(row => row.id === order.id));
  await page.locator('[data-ui-panel="buyer"]').waitFor();
  assert.equal(await page.locator('.aq-fm-mk-order-head').count(), 0);
  assert(!requests.some(path => /\/contracts\/|\/telemetry\/|FarmMapView|maplibre|\/App-|\/admin\//.test(path)));
  await shot('buyer-switch');
  assert.deepEqual(errors, []);
  console.log(surface, lang, 'late 401 ignored, Back safe, order isolated', order.id);
  await page.close();
}

try {
  const context = await browser.newContext();
  const response = await context.request.post(new URL(orderPath, base).href, {
    headers: { 'X-AgriQuill-Write-Token': 'fixture-buyer' },
    data: { produce: 'rice', qty_kg: 4130, needed_by: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
      town: 'Pathein', lat: 16.78, lon: 94.73 },
  });
  assert.equal(response.status(), 201);
  const order = await response.json();
  await context.close();
  for (const profile of profiles) for (const lang of ['en', 'my']) await exercise(...profile, lang, order);
} finally {
  await browser.close();
}
