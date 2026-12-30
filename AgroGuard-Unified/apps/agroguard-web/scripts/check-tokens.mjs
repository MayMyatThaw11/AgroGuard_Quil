import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(process.argv[2] ?? join(here, '../src/features/farm-simulation/components'));
const baselineFile = resolve(process.argv[3] ?? join(here, 'check-tokens.baseline.json'));
const RAW_COLOUR = /(?<!&)#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![0-9a-z_-])|\b(?:rgb|hsl)a?\(\s*[\d.]/gi;
const CHECKED = /\.(tsx?|css)$/;

if (!existsSync(root)) {
  console.error(`No such folder: ${root}`);
  process.exit(2);
}

const baseline = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : {};
const found = new Map();

for (const name of readdirSync(root, { recursive: true }).map(String).sort()) {
  if (!CHECKED.test(name)) continue;
  const file = join(root, name);
  const hits = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .flatMap((line, index) => [...line.matchAll(RAW_COLOUR)].map((match) => `${index + 1} ${match[0]}`));
  if (hits.length) found.set(relative(root, file).replaceAll('\\', '/'), hits);
}

if (process.argv.includes('--counts')) {
  console.log(JSON.stringify(Object.fromEntries([...found].map(([file, hits]) => [file, hits.length])), null, 2));
  process.exit(0);
}

const over = [...found].filter(([file, hits]) => hits.length > (baseline[file] ?? 0));
const total = [...found.values()].reduce((sum, hits) => sum + hits.length, 0);

for (const [file, hits] of over) {
  console.error(`${file}: ${hits.length} raw colours, ${baseline[file] ?? 0} allowed`);
  for (const hit of hits) console.error(`  ${file}:${hit}`);
}
if (over.length) {
  console.error('Use a colour token from the matching scope file instead.');
  process.exit(1);
}
console.log(`No new raw colours. ${total} existing in ${found.size} files.`);
