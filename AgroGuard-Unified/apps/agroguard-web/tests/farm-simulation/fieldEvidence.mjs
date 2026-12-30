import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const SIZES = { P: [360, 800], T: [768, 1024], K: [1440, 900] };

// Z is a 1280 px Chrome window at a real 200% zoom, set through a throwaway profile.
export async function openSurface(browser, surface) {
  if (surface !== 'Z') {
    const [width, height] = SIZES[surface];
    return browser.newPage({ viewport: { width, height }, hasTouch: surface !== 'K' });
  }
  const profile = await mkdtemp(join(tmpdir(), 'aq-zoom-'));
  await mkdir(join(profile, 'Default'));
  await writeFile(join(profile, 'Default', 'Preferences'),
    JSON.stringify({ partition: { default_zoom_level: { x: Math.log(2) / Math.log(1.2) } } }));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome', viewport: null, args: ['--window-size=1280,900', '--enable-unsafe-swiftshader'],
  });
  const page = context.pages()[0] ?? await context.newPage();
  const close = page.close.bind(page);
  page.close = async () => {
    await close().catch(() => {});
    await context.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  };
  return page;
}

export async function assertZoom(page) {
  const seen = await page.evaluate(() => [devicePixelRatio, innerWidth]);
  assert(seen[0] === 2 && seen[1] <= 640, 'expected a real 200% zoom, saw ' + seen);
}

export async function tabTo(page, target, limit = 60) {
  await target.waitFor();
  for (let n = 0; n < limit && !(await target.evaluate(el => el === document.activeElement)); n++)
    await page.keyboard.press('Tab');
  assert(await target.evaluate(el => {
    const ring = node => {
      const style = getComputedStyle(node);
      return style.outlineStyle !== 'none' || style.boxShadow !== 'none';
    };
    return el.matches(':focus-visible') && (ring(el) || (el.type === 'file' && ring(el.parentElement)));
  }), 'keyboard target is unreachable or has no visible focus');
}

export async function rotate(page) {
  const { width, height } = page.viewportSize();
  await page.setViewportSize({ width: height, height: width });
}

// Opt in only on the isolated fixture. Never capture typed credentials.
export async function capture(page, name) {
  const directory = process.env.AQ_EVIDENCE;
  if (!directory) return;
  const url = new URL(page.url());
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Local fixtures only');
  await mkdir(directory, { recursive: true });
  const code = page.locator('#si-code, input[type=password]');
  const filled = await code.evaluateAll(fields => fields.some(field => field.value.length > 0));
  if (!page.viewportSize()) {
    if (filled) return;
    const session = await page.context().newCDPSession(page);
    const { data } = await session.send('Page.captureScreenshot', { format: 'png' });
    await session.detach();
    await writeFile(join(directory, name + '.png'), Buffer.from(data, 'base64'));
    return;
  }
  await page.screenshot({
    path: join(directory, name + '.png'),
    animations: 'disabled',
    mask: filled ? [code] : [],
    maskColor: '#34463b',
  });
}
