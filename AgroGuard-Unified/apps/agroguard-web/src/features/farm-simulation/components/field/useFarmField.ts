import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Proposal } from '../../data/ops/types.ts';
import { getProposals, runWatch } from '../../lib/api.ts';
import { writeErrorText } from '../../lib/apiError.ts';
import { useFieldQueue, useReporter } from '../../lib/useFieldQueue.ts';
import { activeSession } from '../../lib/session.ts';

export interface FarmField {
  readOnly: boolean;
  reporter: string;
  setReporter: (name: string) => void;
  proposals: Proposal[];
  pendingIds: Set<string>;
  queued: number;
  queueReady: boolean;
  held: number;
  pendingPhotos: number;
  online: boolean;
  lastError: string | null;
  conflicts: string[];
  rejected: ReturnType<typeof useFieldQueue>['rejected'];
  correct: ReturnType<typeof useFieldQueue>['correct'];
  watching: boolean;
  watchError: string | null;
  add: ReturnType<typeof useFieldQueue>['add'];
  flush: () => Promise<void>;
  watch: () => Promise<void>;
  refresh: () => Promise<void>;
}

export function useFarmField(farmId: string, onChange?: () => void, readOnly = false, restricted = false): FarmField {
  const [reporter, setReporter] = useReporter();
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [watching, setWatching] = useState(false);
  const [watchError, setWatchError] = useState<string | null>(null);

  const canManage = !restricted || Boolean(activeSession()?.roles.includes('manager'));

  const refresh = useCallback(async () => {
    if (!canManage) {
      setProposals([]);
      return;
    }
    try {
      setProposals((await getProposals(farmId)).proposals);
    } catch {
      return;
    }
  }, [canManage, farmId]);

  const sent = useCallback(() => {
    void refresh();
    onChange?.();
  }, [refresh, onChange]);

  const queue = useFieldQueue(sent, farmId);

  const watch = useCallback(async () => {
    setWatching(true);
    setWatchError(null);
    try {
      await runWatch(farmId);
      await refresh();
    } catch (err) {
      setWatchError(writeErrorText(err, 'watch failed'));
    } finally {
      setWatching(false);
    }
  }, [farmId, refresh]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pendingIds = useMemo(
    () => new Set(queue.items.flatMap((i) => (i.kind === 'decision' ? [i.body.proposal_id] : []))),
    [queue.items]
  );

  return {
    readOnly,
    reporter: activeSession()?.workspace === 'farmer' ? activeSession()!.name : reporter,
    setReporter,
    proposals,
    pendingIds,
    queued: queue.items.length,
    queueReady: queue.ready,
    held: queue.held,
    pendingPhotos:queue.items.filter(item=> item.kind==='photo').length,
    online: queue.online,
    lastError: queue.report?.lastError ?? null,
    conflicts: queue.report?.conflicts.map((c) => c.message) ?? [],
    rejected: queue.rejected,
    correct: queue.correct,
    watching,
    watchError,
    add: queue.add,
    flush: queue.flush,
    watch,
    refresh,
  };
}
