import { localFrame, ringArea } from './fieldsim/localFrame.ts';
import { isSimpleRing, tracedRing } from './farmmap/trace.ts';
import type { FarmTarget } from './farmview/farmTarget.ts';
import { advance, flightPath, makeLab, pauseLab, seekLab, type Lab } from './farmview/fieldLab.ts';

type Job = { id: string; lab: Lab };
export type Unit = {
  jobs: Job[];
  index: number;
  refills: number;
  cancelled: boolean;
  transferSeconds: number | null;
  transferRemaining: number;
  travelElapsed: number;
};
export type Command =
  'tick' | 'pause' | 'resume' | 'disconnect' | 'reconnect' | 'refill' | 'cancel';
export const current = (u: Unit): Job | undefined => u.jobs[u.index];
export const applied = (u: Unit) => u.jobs.reduce((total, job) => total + job.lab.used, 0);

export function schedule(
  target: FarmTarget,
  count: number,
  capacity: 8 | 20,
  scope: 'one' | 'all',
  transferSeconds: number | null = null,
): Unit[] | null {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 4 ||
    (transferSeconds !== null &&
      (!Number.isFinite(transferSeconds) || transferSeconds < 0 || transferSeconds > 3600)) ||
    !['one', 'all'].includes(scope) ||
    ![8, 20].includes(capacity) ||
    (target.kind === 'own' && !target.contract)
  )
    return null;
  const units = Array.from({ length: count }, (): Unit => ({
    jobs: [],
    index: 0,
    refills: 0,
    cancelled: false,
    transferSeconds,
    transferRemaining: 0,
    travelElapsed: 0,
  }));
  const seen = new Set<string>();
  for (const field of target.fields) {
    if (scope === 'one' && field.id !== target.selectedId) continue;
    if (
      !field.id ||
      seen.has(field.id) ||
      field.ring.length > 2000 ||
      field.ring.some(([lat, lon]) => !(Math.abs(lat) < 90 && Math.abs(lon) <= 180))
    )
      return null;
    const frame = localFrame(field.ring);
    if (!frame || ringArea(frame.ring) < 1 || !isSimpleRing(tracedRing(frame.ring))) return null;
    const path = flightPath(frame.ring);
    if (!path.length) return null;
    const unit = units[seen.size % count];
    const lab = makeLab(path, capacity);
    lab.spray = true;
    lab.running = !unit.jobs.length;
    unit.jobs.push({ id: field.id, lab });
    seen.add(field.id);
  }
  return seen.size ? units : null;
}

export function previewPosition(lab: Lab, fraction: number) {
  const preview = { ...lab };
  seekLab(preview, fraction);
  return preview;
}

export function stepUnit(unit: Unit, command: Command): Unit {
  const job = current(unit);
  if (!job || job.lab.done || unit.cancelled) return unit;
  const lab = { ...job.lab };
  const next = { ...unit, jobs: unit.jobs.slice() };
  next.jobs[unit.index] = { ...job, lab };
  if (command === 'tick') {
    if (!lab.running || !lab.online || lab.tank <= 0) return unit;
    if (unit.transferRemaining > 0) {
      const dt = Math.min(0.05, unit.transferRemaining);
      next.transferRemaining = Math.max(0, unit.transferRemaining - dt);
      if (next.transferRemaining < 1e-9) next.transferRemaining = 0;
      next.travelElapsed += dt;
      return next;
    }
    advance(lab, 0.05);
    if (lab.tank <= 0 || lab.done) pauseLab(lab);
    if (lab.done && next.jobs[unit.index + 1]) {
      next.transferRemaining = unit.transferSeconds ?? 0;
      const waiting = next.jobs[++next.index];
      next.jobs[next.index] = {
        ...waiting,
        lab: { ...waiting.lab, tank: lab.tank, running: lab.tank > 0 },
      };
    }
  } else {
    pauseLab(lab);
    if (command === 'disconnect') lab.online = false;
    if (command === 'reconnect') lab.online = true;
    if (command === 'resume' && lab.online && lab.tank > 0) lab.running = true;
    if (command === 'cancel') next.cancelled = true;
    if (command === 'refill' && lab.online && lab.tank === 0) {
      lab.tank = lab.capacity;
      next.refills++;
    }
  }
  return next;
}
