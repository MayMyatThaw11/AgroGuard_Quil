import type { StorageLike } from '../paddySettings.ts';
import type { CropId } from './farmMapTypes.ts';
import { getOutlook, produceForCrop } from './market.ts';
import type { MarketAccess } from './marketAccess.ts';
import { getCues, loadCueState, showCue, type Cue } from './marketCues.ts';
import { loadActiveProducer, myProducers } from './producers.ts';
import type { AdviceItem } from './today.ts';

const AHEAD_DAYS = 21;

export interface TodaySignals {
  advice: AdviceItem[];
  cues: Cue[];
}

async function activeCues(storage: StorageLike | null): Promise<Cue[]> {
  const rows = await myProducers();
  const id = loadActiveProducer(storage);
  const mine = rows.find((p) => p.id === id) ?? (rows.length === 1 ? rows[0] : null);
  if (!mine) return [];
  const saved = loadCueState(storage);
  return (await getCues(mine.id, saved.seenAt)).filter((cue) => showCue(cue, saved));
}

export async function loadTodaySignals(access: MarketAccess, town: string, crop: CropId, storage: StorageLike | null): Promise<TodaySignals> {
  if (access !== 'on') return { advice: [], cues: [] };
  const on = new Date(Date.now() + AHEAD_DAYS * 86400000).toISOString().slice(0, 10);
  const [advice, cues] = await Promise.all([
    getOutlook(town, produceForCrop(crop)[0], on).then((outlook) => outlook.advice ?? [], () => []),
    activeCues(storage).catch(() => []),
  ]);
  return { advice, cues };
}

export async function loadCueCount(access: MarketAccess, storage: StorageLike | null): Promise<number> {
  if (access !== 'on') return 0;
  const [cue] = await activeCues(storage).catch(() => []);
  if (!cue) return 0;
  return cue.kind === 'new-buyers' ? Number(cue.params.n) || 1 : 1;
}
