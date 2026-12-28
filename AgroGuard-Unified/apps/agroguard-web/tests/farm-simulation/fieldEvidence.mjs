import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

// Opt in only on the isolated fixture. Never capture typed credentials.
export async function capture(page, name) {
  const directory = process.env.AQ_EVIDENCE;
  if (!directory) return;
  const url = new URL(page.url());
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Local fixtures only');
  await mkdir(directory, { recursive: true });
  const code = page.locator('#si-code, input[type=password]');
  const filled = await code.evaluateAll(fields => fields.some(field => field.value.length > 0));
  await page.screenshot({
    path: join(directory, name + '.png'),
    animations: 'disabled',
    mask: filled ? [code] : [],
    maskColor: '#34463b',
  });
}
