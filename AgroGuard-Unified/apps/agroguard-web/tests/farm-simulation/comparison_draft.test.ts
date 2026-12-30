import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAFT_KEY,
  clearDrafts,
  draftOffer,
  keepDraftsFor,
  latestDraft,
  removeDraft,
  saveDraft,
  type ComparisonDraft,
  type DraftScope,
} from '../../src/features/farm-simulation/lib/comparisonDraft.ts';

const data = new Map<string, string>();
const storage = {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => void data.set(key, value),
  removeItem: (key: string) => void data.delete(key),
};
const scope: DraftScope = { mode: 'authorized', farm_id: 'farm_a', parcel_id: 'F-01', contract_hash: 'sha-1' };
const draft: ComparisonDraft = {
  common: { rice_cycles: '1', yield: '4.1' },
  animals: { fish: { cycles: '1', species: 'Example fish' } },
  kind: 'fish',
  applied: null,
  manual: null,
  revision: 7,
};
beforeEach(() => data.clear());

test('a 4.1 draft is offered again to the same account, parcel and contract', () => {
  assert.equal(saveDraft(storage, 'ann', scope, draft), true);
  const offer = draftOffer(storage, 'ann', scope);
  assert.equal(offer?.status, 'same');
  assert.deepEqual(offer?.entry.draft, draft);
  assert.equal(latestDraft(storage, 'ann')?.scope.parcel_id, 'F-01');
});

test('another account, farm or parcel never sees the draft', () => {
  saveDraft(storage, 'ann', scope, draft);
  assert.equal(draftOffer(storage, 'bo', scope), null);
  assert.equal(latestDraft(storage, 'bo'), null);
  assert.equal(draftOffer(storage, 'ann', { ...scope, farm_id: 'farm_b' }), null);
  assert.equal(draftOffer(storage, 'ann', { ...scope, parcel_id: 'F-02' }), null);
  assert.equal(draftOffer(storage, 'ann', { ...scope, mode: 'example' }), null);
});

test('no signed-in account means nothing is kept', () => {
  assert.equal(saveDraft(storage, null, scope, draft), false);
  assert.equal(data.size, 0);
});

test('a changed contract asks for review and leaves the saved baseline as it was', () => {
  saveDraft(storage, 'ann', scope, draft);
  const offer = draftOffer(storage, 'ann', { ...scope, contract_hash: 'sha-2' });
  assert.equal(offer?.status, 'review');
  assert.equal(offer?.entry.scope.contract_hash, 'sha-1');
  assert.equal(draftOffer(storage, 'ann', scope)?.status, 'same');
});

test('discard removes one parcel and sign-out removes every draft', () => {
  const other = { ...scope, parcel_id: 'F-02' };
  saveDraft(storage, 'ann', scope, draft);
  saveDraft(storage, 'ann', other, draft);
  removeDraft(storage, 'ann', scope);
  assert.equal(draftOffer(storage, 'ann', scope), null);
  assert.equal(draftOffer(storage, 'ann', other)?.status, 'same');
  clearDrafts(storage);
  assert.equal(data.has(DRAFT_KEY), false);
});

test('a different person signing in deletes the previous person drafts', () => {
  saveDraft(storage, 'ann', scope, draft);
  keepDraftsFor(storage, 'ann');
  assert.equal(data.has(DRAFT_KEY), true);
  keepDraftsFor(storage, 'bo');
  assert.equal(data.has(DRAFT_KEY), false);
});

test('unreadable or unknown versions are ignored instead of filling the form', () => {
  saveDraft(storage, 'ann', scope, draft);
  const stored = JSON.parse(data.get(DRAFT_KEY)!);
  data.set(DRAFT_KEY, JSON.stringify({ ...stored, version: 0 }));
  assert.equal(draftOffer(storage, 'ann', scope), null);
  data.set(DRAFT_KEY, '{broken');
  assert.equal(draftOffer(storage, 'ann', scope), null);
  stored.entries[0].draft.common.yield = 4.1;
  data.set(DRAFT_KEY, JSON.stringify(stored));
  assert.equal(draftOffer(storage, 'ann', scope), null);
});

test('blocked storage reports that the draft was not saved', () => {
  const blocked = { ...storage, setItem: () => { throw new Error('blocked'); } };
  assert.equal(saveDraft(blocked, 'ann', scope, draft), false);
});
