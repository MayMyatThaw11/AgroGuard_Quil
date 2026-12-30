import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { accessCode, decideProposal, getAuthMe, postReading, putPhotoChunk, producerToken } from './api.ts';
import { followupKey, reportFollowup } from './followups.ts';
import { planToken } from './quota.ts';
import { createProducer } from './farmmap/producers.ts';
import { ApiError } from './apiError.ts';
import { type QueuedItem, type SendOutcome, type FlushReport } from './fieldQueue.ts';
import { acknowledge, clearReviewedDecision, correctReading, earlierDrafts, entries, isCurrent, persist, type Entry } from './fieldStore.ts';
import { activeSession, REPORTER_KEY } from './session.ts';
import { useLang } from './i18n.ts';

export async function sendItem(item: QueuedItem, farmId?: string): Promise<SendOutcome> {
  try {
    if (item.kind === 'producer') {
      await createProducer(item.body);
    } else if (item.kind === 'followup') {
      if (!farmId) return { result: 'retry', message: 'Open the farm to send this report' };
      const saved = await reportFollowup(farmId, item.id, item.body);
      if (saved.farm_id !== farmId || saved.status !== 'open' || followupKey(saved) !== followupKey(item.body)) {
        return { result: 'retry', message: 'Report receipt could not be verified' };
      }
    } else if (item.kind === 'decision') {
      const { proposal_id, decision, decided_by } = item.body;
      const receipt = await decideProposal(proposal_id, decision, decided_by);
      if (
        !farmId || receipt.farm_id !== farmId || receipt.proposal_id !== proposal_id ||
        receipt.status !== decision || receipt.decided_by !== decided_by ||
        !receipt.ledger_commit_hash?.trim()
      ) {
        return { result: 'retry', message: 'Decision receipt could not be verified' };
      }
    } else {
      const { photo_base64, ...data } = item.body;
      const photo = item.kind === 'photo';
      const session = activeSession();
      if (photo && session?.assignment_revision) {
        const bytes = Uint8Array.from(atob(photo_base64 ?? ''), (ch) => ch.charCodeAt(0));
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const digest = 'sha256:' + Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
        let offset = 0;
        while (offset < bytes.length && activeSession() === session) {
          const result = await putPhotoChunk(item.id, data.device_id, bytes, digest, offset);
          if (
            result.device_id !== data.device_id ||
            result.submission_id !== item.id ||
            result.assignment_revision !== session.assignment_revision
          )
            break;
          if (result.evidence === digest && result.photo_pending === false) return { result: 'done' };
          if (!result.next_offset || result.next_offset <= offset || result.next_offset >= bytes.length) break;
          offset = result.next_offset;
        }
        return { result: 'retry', message: 'Photo confirmation pending' };
      }
      const out = await postReading(
        {
          ...data,
          submission_id: item.id,
          ...(photo ? { photo_base64 } : { photo_pending: Boolean(photo_base64) }),
        },
        photo
      );
      if (
        out.submission_id !== item.id ||
        out.device_id !== data.device_id ||
        out.assignment_revision !== session?.assignment_revision
      ) {
        return { result: 'retry', message: 'Reading receipt could not be verified' };
      }
      if (photo) {
        const bytes = Uint8Array.from(atob(photo_base64 ?? ''), (ch) => ch.charCodeAt(0));
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const digest = 'sha256:' + Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
        return out.evidence === digest && out.photo_pending === false
          ? { result: 'done' }
          : { result: 'retry', message: 'Photo confirmation pending' };
      }
      const missing = Object.entries(data.values).filter(
        ([key, value]) => !out.stored.some((row) => row.metric === key && row.value === value)
      );
      if (out.rejected.length) {
        if (!missing.length || missing.some(([key]) => !out.rejected.some((r) => r.field === key))) {
          return { result: 'retry', message: 'Incomplete reading receipt' };
        }
        return {
          result: 'conflict',
          photoPending: out.photo_pending,
          message: out.rejected.map((r) => r.field + ' · ' + r.reason).join(', '),
          remaining: {
            ...item,
            body: {
              ...data,
              values: Object.fromEntries(missing),
              ...(!out.photo_pending && !out.evidence && photo_base64 ? { photo_base64 } : {}),
            },
          },
        };
      }
      if (missing.length || (photo_base64 && !out.photo_pending && !out.evidence)) {
        return { result: 'retry', message: 'Incomplete reading receipt' };
      }
      if (out.photo_pending) return { result: 'done', photoPending: true };
    }
    return { result: 'done' };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
      return { result: 'retry', message: 'Check your farm access code and assignment before retrying' };
    }
    if (err instanceof ApiError && err.status >= 400 && err.status < 500 && ![408, 429].includes(err.status)) {
      return { result: 'conflict', message: err.message };
    }
    return { result: 'retry', message: err instanceof Error ? err.message : 'network unavailable' };
  }
}

export function useFieldQueue(onSent?: () => void, farmId?: string) {
  const session = activeSession();
  const account = session?.account ?? session?.name ?? 'local-training';
  const scope = JSON.stringify([
    account,
    farmId ?? null,
    ...(session?.assignment_revision ? [session.assignment_revision] : []),
  ]);
  const [state, setState] = useState<{ scope: string; rows: Entry[]; error: string | null }>({
    scope: '',
    rows: [],
    error: null,
  });
  const [online, setOnline] = useState(() => navigator.onLine);
  const my = useLang() === 'my';
  const storageFailure = my
    ? 'သိမ်း၍ မရပါ။ ဖုန်းတွင် နေရာလွတ် စစ်ဆေးပါ။'
    : 'Could not save on this device. Check free space and retry.';
  const sent = useRef(onSent);
  const [held, setHeld] = useState(0);
  useEffect(() => {
    let alive = true;
    setHeld(0);
    if (session?.assignment_revision)
      void earlierDrafts(account, scope)
        .then((count) => {
          if (alive) setHeld(count);
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [account, scope, session]);
  sent.current = onSent;
  const queue = useMemo(
    () => ({ active: false, sending: false, photos: false, rerun: false, mediaAdded: false }),
    [scope]
  );

  const refresh = useCallback(
    async (error: string | null = null) => {
      const rows = await entries(scope);
      if (queue.active) setState({ scope, rows, error });
      return rows;
    },
    [queue, scope]
  );

  const flush = useCallback(async () => {
    if (!queue.active) return;
    if (queue.sending) {
      queue.rerun = true;
      return;
    }
    queue.sending = true;
    try {
      const first = await refresh();
      if (!first.some((r) => !r.issue) || !navigator.onLine) return;
      const identity = () => JSON.stringify([accessCode(), planToken(), producerToken()]);
      const checked = identity();
      const me = await getAuthMe();
      if (!queue.active) return;
      if (
        activeSession() !== session ||
        identity() !== checked ||
        (me.account ?? me.name ?? 'local-training') !== account ||
        me.assignment_revision !== session?.assignment_revision ||
        (farmId && Array.isArray(me.farms) && !me.farms.includes(farmId)) ||
        me.workspace === 'unassigned' ||
        (session?.workspace && session.workspace !== me.workspace)
      ) {
        await refresh('Farm assignment changed. Sign in again.');
        return;
      }
      const drain = async (photos: boolean) => {
        let changed = false;
        let failure: string | null = null;
        const batch = photos ? await entries(scope) : first;
        for (const next of batch) {
          if (next.issue || (next.item.kind === 'photo') !== photos) continue;
          if (!(await isCurrent(next))) continue;
          if (!queue.active || !navigator.onLine || activeSession() !== session || identity() !== checked) break;
          if (next.item.kind === 'decision' && me.workspace === 'farmer' && !me.roles.includes('manager')) {
            failure = my ? 'ဆုံးဖြတ်ချက်ပို့ရန် မန်နေဂျာခွင့် လိုအပ်ပါသည်။' : 'Manager access is required to send a decision.';
            continue;
          }
          const result = await sendItem(next.item, farmId);
          if (result.result === 'retry') {
            failure = result.message;
            break;
          }
          await acknowledge(next, result);
          if (result.photoPending) queue.mediaAdded = true;
          changed = true;
          // A receipt may replace a reading with a photo or a correction.
          // Only a fresh store read can establish that the last item is gone.
          if (queue.active && result.result === 'done' && !result.photoPending)
            setState((prev) => {
              if (prev.scope !== scope || prev.rows.length <= 1) return prev;
              return { ...prev, rows: prev.rows.filter((row) => row.item.id !== next.item.id || row.item.kind !== next.item.kind) };
            });
        }
        if ((changed || failure) && queue.active) await refresh(failure);
        if (changed && queue.active) sent.current?.();
      };
      await drain(false);
      if (!queue.photos && queue.active) {
        queue.photos = true;
        queue.mediaAdded = false;
        void drain(true)
          .catch(() => setState((prev) => ({ ...prev, error: storageFailure })))
          .finally(() => {
            queue.photos = false;
            if (queue.active && queue.mediaAdded) void flush();
          });
      }
    } catch (err) {
      if (queue.active) setState((prev) => ({ ...prev, error: err instanceof Error ? err.message : storageFailure }));
    } finally {
      queue.sending = false;
      if (queue.rerun && queue.active) {
        queue.rerun = false;
        void flush();
      }
    }
  }, [account, farmId, my, queue, refresh, scope, session, storageFailure]);

  const add = useCallback(
    async (item: QueuedItem) => {
      try {
        if (!queue.active || activeSession() !== session) return false;
        await persist(scope, item);
        if (queue.sending) void refresh().catch(() => setState((prev) => ({ ...prev, error: storageFailure })));
        void flush();
        return true;
      } catch {
        setState((prev) => ({ ...prev, error: storageFailure }));
        return false;
      }
    },
    [scope, flush, queue, session, storageFailure, refresh]
  );

  useEffect(() => {
    queue.active = true;
    const up = () => {
      setOnline(true);
      void flush();
    };
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    void flush();
    return () => {
      queue.active = false;
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, [flush, queue]);

  const rows = state.scope === scope ? state.rows : [];
  const acceptRecorded = async (row: Entry) => {
    if (row.scope !== scope || !queue.active || activeSession() !== session) return;
    try {
      await clearReviewedDecision(row);
      await refresh();
    } catch {
      setState((prev) => ({ ...prev, error: storageFailure }));
    }
  };
  const correct = async (row: Entry, values: Record<string, number>) => {
    if (row.scope !== scope || !queue.active || activeSession() !== session) return;
    try {
      await correctReading(row, values, newId());
      void flush();
    } catch {
      setState((prev) => ({ ...prev, error: storageFailure }));
    }
  };
  const items = rows.map((row) => row.item);
  const report: FlushReport = {
    sent: 0,
    pending: items.length,
    lastError: state.scope === scope ? state.error : null,
    conflicts: rows.flatMap((r) => (r.issue ? [{ item: r.item, message: r.issue }] : [])),
  };
  return { ready: state.scope === scope, items, report, online, add, flush, correct, acceptRecorded, held, rejected: rows.filter((row) => row.issue) };
}

export function useReporter(): [string, (name: string) => void] {
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(REPORTER_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const update = useCallback((next: string) => {
    setName(next);
    try {
      localStorage.setItem(REPORTER_KEY, next);
    } catch {
      return;
    }
  }, []);
  return [name, update];
}

export function newId(): string {
  return 'q_' + crypto.randomUUID();
}
