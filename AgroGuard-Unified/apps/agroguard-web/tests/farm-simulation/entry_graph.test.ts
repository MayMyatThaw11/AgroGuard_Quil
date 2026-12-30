import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../src/features/farm-simulation/', import.meta.url));
const heavy = /^(?:maplibre-gl|three|@react-three|chart\.js|react-chartjs-2|@fullcalendar)(?:\/|$)/;

function staticPackages(entry: string): Map<string, string> {
  const packages = new Map<string, string>();
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^'"`;]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)) {
      const name = match[1];
      if (!name.startsWith('.')) {
        packages.set(name, file);
        continue;
      }
      const base = resolve(dirname(file), name);
      const found = [base, base + '.ts', base + '.tsx', base + '/index.ts'].find((path) => existsSync(path) && statSync(path).isFile());
      if (found && /\.tsx?$/.test(found)) visit(found);
    }
  };
  visit(resolve(root, entry));
  return packages;
}

for (const entry of ['main.tsx', 'components/field/FieldApp.tsx', 'components/Procurement.tsx', 'components/Selling.tsx', 'components/SignIn.tsx', 'App.tsx']) {
  test(`${entry} opens without map, 3D, chart or calendar code`, () => {
    const found = [...staticPackages(entry)].filter(([name]) => heavy.test(name));
    assert.deepEqual(found, []);
  });
}

test('the farmer workspace never requests the farm index', () => {
  const source = readFileSync(resolve(root, 'components/field/FieldApp.tsx'), 'utf8');
  assert.equal(/\blistContracts\b/.test(source), false);
});
