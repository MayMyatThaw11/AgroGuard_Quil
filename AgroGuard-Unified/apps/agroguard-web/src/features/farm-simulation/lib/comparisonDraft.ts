import type { Benchmark } from '../components/RegionalRecords.tsx';
import type { ScenarioContext } from './scenario.ts';

export const DRAFT_KEY = 'agriquill.comparisonDrafts';
const VERSION = 1;
const MAX_ENTRIES = 20;

type Values = Record<string, string>;
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type DraftScope = Pick<ScenarioContext, 'mode' | 'farm_id' | 'parcel_id' | 'contract_hash'>;

export interface ComparisonDraft {
  common: Values;
  animals: Record<string, Values>;
  kind: string;
  applied: Benchmark | null;
  manual: string | null;
  revision: number;
}

export interface DraftEntry {
  scope: DraftScope;
  draft: ComparisonDraft;
  savedAt: string;
}

export interface DraftOffer {
  status: 'same' | 'review';
  entry: DraftEntry;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isValues = (value: unknown): value is Values =>
  isObject(value) && Object.values(value).every((item) => typeof item === 'string');
const textOrNull = (value: unknown) => value === null || typeof value === 'string';

function isEntry(value: unknown): value is DraftEntry {
  if (!isObject(value) || !isObject(value.scope) || !isObject(value.draft)) return false;
  const { scope, draft } = value;
  return (
    typeof value.savedAt === 'string' &&
    Number.isFinite(Date.parse(value.savedAt)) &&
    (scope.mode === 'authorized' || scope.mode === 'example') &&
    typeof scope.farm_id === 'string' &&
    typeof scope.parcel_id === 'string' &&
    textOrNull(scope.contract_hash) &&
    isValues(draft.common) &&
    isObject(draft.animals) &&
    Object.values(draft.animals).every(isValues) &&
    ['fish', 'shrimp', 'poultry'].includes(String(draft.kind)) &&
    textOrNull(draft.manual) &&
    Number.isSafeInteger(draft.revision) &&
    (draft.applied === null ||
      (isObject(draft.applied) &&
        typeof draft.applied.benchmark_id === 'string' &&
        typeof draft.applied.version === 'string' &&
        typeof draft.applied.available_on === 'string' &&
        typeof draft.applied.yield_tonnes_per_ha === 'number'))
  );
}

function read(storage: DraftStorage | null, account: string | null | undefined): DraftEntry[] {
  if (!storage || !account) return [];
  try {
    const stored: unknown = JSON.parse(storage.getItem(DRAFT_KEY) ?? 'null');
    if (!isObject(stored) || stored.version !== VERSION || stored.account !== account || !Array.isArray(stored.entries)) return [];
    return stored.entries.filter(isEntry);
  } catch {
    return [];
  }
}

function write(storage: DraftStorage, account: string, entries: DraftEntry[]): boolean {
  try {
    if (entries.length) storage.setItem(DRAFT_KEY, JSON.stringify({ version: VERSION, account, entries }));
    else storage.removeItem(DRAFT_KEY);
    return true;
  } catch {
    return false;
  }
}

const samePlace = (a: DraftScope, b: DraftScope) =>
  a.mode === b.mode && a.farm_id === b.farm_id && a.parcel_id === b.parcel_id;

export function saveDraft(storage: DraftStorage | null, account: string | null | undefined, scope: DraftScope, draft: ComparisonDraft): boolean {
  if (!storage || !account) return false;
  const { mode, farm_id, parcel_id, contract_hash } = scope;
  const entry: DraftEntry = { scope: { mode, farm_id, parcel_id, contract_hash }, draft, savedAt: new Date().toISOString() };
  const others = read(storage, account).filter((item) => !samePlace(item.scope, scope));
  return write(storage, account, [entry, ...others].slice(0, MAX_ENTRIES));
}

export function draftOffer(storage: DraftStorage | null, account: string | null | undefined, scope: DraftScope): DraftOffer | null {
  const entry = read(storage, account).find((item) => samePlace(item.scope, scope));
  if (!entry) return null;
  return { status: entry.scope.contract_hash === scope.contract_hash ? 'same' : 'review', entry };
}

export function latestDraft(storage: DraftStorage | null, account: string | null | undefined): DraftEntry | null {
  return read(storage, account)[0] ?? null;
}

export function removeDraft(storage: DraftStorage | null, account: string | null | undefined, scope: DraftScope): void {
  if (!storage || !account) return;
  write(storage, account, read(storage, account).filter((item) => !samePlace(item.scope, scope)));
}

export function clearDrafts(storage: DraftStorage | null): void {
  try {
    storage?.removeItem(DRAFT_KEY);
  } catch {
    return;
  }
}

export function keepDraftsFor(storage: DraftStorage | null, account: string | null | undefined): void {
  if (!storage) return;
  try {
    const stored: unknown = JSON.parse(storage.getItem(DRAFT_KEY) ?? 'null');
    if (stored === null || (account && isObject(stored) && stored.account === account)) return;
  } catch {
    clearDrafts(storage);
    return;
  }
  clearDrafts(storage);
}

export function draftStorage(): DraftStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
