import type { CrewTask, LivePaddy } from '../data/ops/types.ts';

export type NextStep =
  | { kind: 'measure'; paddyId: string; more: number }
  | { kind: 'job'; task: CrewTask }
  | { kind: 'blocked'; task: CrewTask }
  | { kind: 'passed'; task: CrewTask }
  | { kind: 'none' };

export function nextStep(
  paddies: LivePaddy[],
  tasks: CrewTask[],
  now: string | undefined,
  loggedDevices: Set<string>,
  planned: boolean
): NextStep | null {
  if (paddies.length === 0) return null;
  const unread = paddies.filter((p) => p.device_id && p.now === undefined && !loggedDevices.has(p.device_id));
  if (unread.length > 0) return { kind: 'measure', paddyId: unread[0].id, more: unread.length - 1 };
  if (!planned) return null;
  const todays = tasks
    .filter(
      ({ blocked_reason, schedule }) =>
        !blocked_reason &&
        schedule?.status === 'scheduled' &&
        !!now &&
        schedule.start?.slice(0, 10) === now.slice(0, 10)
    )
    .sort((a, b) => (a.schedule?.start ?? '').localeCompare(b.schedule?.start ?? ''));
  const job = todays.find(({ schedule }) => (schedule?.end ?? schedule?.start ?? '') > (now ?? ''));
  if (job) return { kind: 'job', task: job };
  const blocked = tasks.find((t) => t.blocked_reason);
  if (blocked) return { kind: 'blocked', task: blocked };
  return todays.length > 0 ? { kind: 'passed', task: todays[todays.length - 1] } : { kind: 'none' };
}
