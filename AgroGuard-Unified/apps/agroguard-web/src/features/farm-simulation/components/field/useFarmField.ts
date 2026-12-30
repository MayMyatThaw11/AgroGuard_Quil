import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Proposal } from '../../data/ops/types.ts';
import { getProposals, runWatch } from '../../lib/api.ts';
import { getFollowups, type Followup, type FollowupDraft } from '../../lib/followups.ts';
import { writeErrorText } from '../../lib/apiError.ts';
import { useFieldQueue, useReporter } from '../../lib/useFieldQueue.ts';
import { activeSession } from '../../lib/session.ts';

export interface FarmField {
  readOnly: boolean;
  reporter: string;
  setReporter: (name: string) => void;
  proposals: Proposal[];
  pendingIds: Set<string>;
  loggedDevices: Set<string>;
  followups: Followup[];
  followupsFailed: boolean;
  waitingFollowups: FollowupDraft[];
  queued: number;
  queueReady: boolean;
  held: number;
  pendingPhotos: number;
  online: boolean;
  lastError: string | null;
  conflicts: string[];
  rejected: ReturnType<typeof useFieldQueue>['rejected'];
  correct: ReturnType<typeof useFieldQueue>['correct'];
  acceptRecorded: ReturnType<typeof useFieldQueue>['acceptRecorded'];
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
  const requestId = useRef(0);
  const [followups, setFollowups] = useState<Followup[]>([]);
  const [followupsFailed, setFollowupsFailed] = useState(false);
  const [logged, setLogged] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    void getFollowups(farmId)
      .then((result) => {
        if (id !== requestId.current) return;
        setFollowups(result.followups);
        setFollowupsFailed(false);
      })
      .catch(() => {
        if (id === requestId.current) setFollowupsFailed(true);
      });
    if (!canManage) {
      setProposals([]);
      return;
    }
    try {
      const result = await getProposals(farmId);
      if (id === requestId.current) setProposals(result.proposals);
    } catch {
      return;
    }
  }, [canManage, farmId]);

  const sent = useCallback(() => {
    void refresh();
    onChange?.();
  }, [refresh, onChange]);

  const queue = useFieldQueue(sent, farmId);

  const queueAdd = queue.add;
  const add = useCallback<typeof queueAdd>(
    async (item) => {
      const saved = await queueAdd(item);
      if (saved && item.kind === 'reading') setLogged((ids) => [...ids, item.body.device_id]);
      return saved;
    },
    [queueAdd]
  );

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

  const loggedDevices = useMemo(
    () => new Set([...logged, ...queue.items.flatMap((i) => (i.kind === 'reading' ? [i.body.device_id] : []))]),
    [logged, queue.items]
  );

  return {
    readOnly,
    reporter: activeSession()?.workspace === 'farmer' ? activeSession()!.name : reporter,
    setReporter,
    proposals: canManage ? proposals.filter((p) => p.farm_id === farmId) : [],
    pendingIds,
    loggedDevices,
    followups: followups.filter((row) => row.farm_id === farmId),
    followupsFailed,
    waitingFollowups: queue.items.flatMap((i) => (i.kind === 'followup' ? [i.body] : [])),
    queued: queue.items.length,
    queueReady: queue.ready,
    held: queue.held,
    pendingPhotos:queue.items.filter(item=> item.kind==='photo').length,
    online: queue.online,
    lastError: queue.report?.lastError ?? null,
    conflicts: queue.report?.conflicts.map((c) => c.message) ?? [],
    rejected: queue.rejected,
    correct: queue.correct,
    acceptRecorded: queue.acceptRecorded,
    watching,
    watchError,
    add,
    flush: queue.flush,
    watch,
    refresh,
  };
}
