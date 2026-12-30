import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../scripts/check-tokens.mjs', import.meta.url));

function run(files: Record<string, string>, baseline?: Record<string, number>) {
  const dir = mkdtempSync(join(tmpdir(), 'tokens-'));
  try {
    mkdirSync(join(dir, 'src'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, 'src', name), text);
    writeFileSync(join(dir, 'baseline.json'), JSON.stringify(baseline ?? {}));
    return spawnSync(process.execPath, [SCRIPT, join(dir, 'src'), join(dir, 'baseline.json')], { encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a planted raw colour fails and names the file and line', () => {
  const out = run({ 'Card.tsx': "const a = 1;\nconst color = '#123456';\n" });
  assert.equal(out.status, 1);
  assert.match(out.stderr, /Card\.tsx:2 #123456/);
});

test('an arbitrary Tailwind colour and an rgb value fail too', () => {
  assert.equal(run({ 'A.tsx': '<p className="text-[#fff]" />' }).status, 1);
  assert.equal(run({ 'A.css': '.a { color: rgba(1, 2, 3, 0.4); }' }).status, 1);
});

test('tokens, ids and anchors pass', () => {
  const out = run({ 'A.tsx': '<a href="#farm" className="text-(--ops-red)" style={{ color: "var(--aq-clay-700)" }} />' });
  assert.equal(out.status, 0, out.stderr);
});

test('known violations are counted, and one more in the same file fails', () => {
  const known = run({ 'A.tsx': "'#111111'" }, { 'A.tsx': 1 });
  assert.equal(known.status, 0, known.stderr);
  assert.match(known.stdout, /1 existing/);
  assert.equal(run({ 'A.tsx': "'#111111' '#222222'" }, { 'A.tsx': 1 }).status, 1);
});
