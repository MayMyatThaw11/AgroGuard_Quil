import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onboardText } from '../../src/features/farm-simulation/components/onboard/onboardText.ts';
import { farmProblems, fileProblems, missingUnlocks, type OnboardDraft } from '../../src/features/farm-simulation/lib/onboardFiles.ts';

const EMPTY: OnboardDraft = { farmId: '', name: '', country: '', utcOffset: 'x', standard: '', registeredBy: '', boundaries: null, fieldsCsv: '', readingsCsv: '', inputsCsv: '', assets: [] };
const DIR = new URL('../../src/features/farm-simulation/components/onboard/', import.meta.url);

test('every onboarding word and problem has a Burmese text', () => {
  const words = ['OnboardFarmDialog.tsx', 'OnboardParts.tsx'].flatMap((file) =>
    [...readFileSync(new URL(file, DIR), 'utf8').matchAll(/\bt\('([^']+)'\)/g)].map((m) => m[1])
  );
  const problems = [...farmProblems(EMPTY), ...fileProblems(EMPTY), ...missingUnlocks(EMPTY).flatMap((m) => [m.item, m.unlocks])];
  assert.ok(words.length > 25 && problems.length > 10);
  for (const word of [...words, ...problems]) assert.match(onboardText(word, true), /[\u1000-\u109f]/, word);
  assert.equal(onboardText('Next', false), 'Next');
});
