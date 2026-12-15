import type { XZ } from '../fieldsim/localFrame.ts';

export type Leg = { a: XZ; b: XZ; length: number; work: boolean };
export function flightPath(ring: readonly XZ[]): Leg[] {
  if (ring.length < 3 || ring.some((p) => !p.every(Number.isFinite))) return [];
  const zs = ring.map((p) => p[1]);
  const bottom = Math.min(...zs);
  const height = Math.max(...zs) - bottom;
  const legs: Leg[] = [];
  const add = (a: XZ, b: XZ, work: boolean) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length > 0.01) legs.push({ a, b, work, length });
  };
  for (let i = 0; i < 8; i++) {
    const z = bottom + (height * (i + 0.5)) / 8;
    const hits: number[] = [];
    ring.forEach(([x, y], j) => {
      const [u, v] = ring[(j + 1) % ring.length];
      if (y > z !== v > z) hits.push(x + ((u - x) * (z - y)) / (v - y));
    });
    hits.sort((a, b) => (i % 2 ? b - a : a - b));
    for (let j = 1; j < hits.length; j += 2) {
      const x = hits[j - 1],
        dx = hits[j] - x;
      if (Math.abs(dx) < 0.2) continue;
      const a: XZ = [x + 0.06 * dx, z],
        b: XZ = [x + 0.94 * dx, z];
      if (legs.length) add(legs[legs.length - 1].b, a, false);
      add(a, b, true);
    }
  }
  return legs;
}

export function dividePasses(route: Leg[], count: number): Leg[][] {
  const rows = [...new Set(route.filter(l => l.work).map(l => l.a[1]))];
  if (!Number.isInteger(count) || count < 1 || count > Math.min(4, rows.length)) return [];
  const starts = Array.from({ length: count }, (_, i) =>
    route.findIndex(l => l.work && l.a[1] === rows[Math.floor(i * rows.length / count)]),
  );
  return starts.map((start, i) => {
    const end = starts[i + 1] ?? route.length;
    return route.slice(start, route[end - 1].work ? end : end - 1);
  });
}

export const makeLab = (route: Leg[], capacity: 8 | 20 = 8) => ({
  route,
  total: route.reduce((s, l) => s + l.length, 0),
  leg: 0,
  offset: 0,
  x: route[0]?.a[0] ?? 0,
  z: route[0]?.a[1] ?? 0,
  heading: 0,
  running: false,
  done: !route.length,
  working: false,
  spray: false,
  online: true,
  capacity,
  tank: Number(capacity),
  used: 0,
  distance: 0,
  flow: 0,
  goal: 1.2,
  drive: 0,
  integral: 0,
  last: 0,
  elapsed: 0,
  carry: 0,
  rate: 1,
});
export type Lab = ReturnType<typeof makeLab>;

function stopFlow(lab: Lab) {
  lab.flow = lab.drive = lab.integral = lab.last = 0;
}

function water(lab: Lab, dt: number) {
  if (!lab.spray || !lab.online || !lab.working || lab.tank <= 0) return stopFlow(lab);
  const error = lab.goal - lab.flow;
  const derivative = (lab.last - lab.flow) / dt;
  lab.last = lab.flow;
  const sum = lab.integral + error * dt;
  const output = 0.42 * error + 0.74 * sum + 0.025 * derivative;
  if (!((output > 1 && error > 0) || (output < 0 && error < 0))) lab.integral = sum;
  lab.drive = Math.max(0, Math.min(1, output));
  lab.flow += (2 * lab.drive - lab.flow) * (1 - Math.exp(-dt / 0.32));
  const litres = Math.min(lab.tank, (lab.flow * dt) / 60);
  lab.tank -= litres;
  lab.used += litres;
  if (lab.tank <= 0) stopFlow(lab);
}

export function pauseLab(lab: Lab) {
  lab.running = false;
  stopFlow(lab);
}

export function seekLab(lab: Lab, fraction: number) {
  if (!lab.route.length || !Number.isFinite(fraction)) return;
  pauseLab(lab);
  lab.carry = 0;
  lab.distance = Math.max(0, Math.min(1, fraction)) * lab.total;
  lab.done = lab.distance >= lab.total;
  let offset = lab.distance;
  let index = 0;
  while (index < lab.route.length - 1 && offset >= lab.route[index].length) {
    offset -= lab.route[index++].length;
  }
  const leg = lab.route[index];
  lab.leg = index;
  lab.offset = offset;
  lab.working = false;
  const t = offset / leg.length;
  lab.x = leg.a[0] + (leg.b[0] - leg.a[0]) * t;
  lab.z = leg.a[1] + (leg.b[1] - leg.a[1]) * t;
  lab.heading = Math.atan2(leg.b[0] - leg.a[0], leg.b[1] - leg.a[1]);
}

const STEP = 0.05;
export function advance(lab: Lab, seconds: number) {
  if (!lab.running || lab.done) return stopFlow(lab);
  if (!lab.spray || !lab.online) stopFlow(lab);
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  lab.carry += Math.min(seconds, 0.25) * lab.rate;
  while (lab.carry + 1e-9 >= STEP && !lab.done) {
    lab.carry -= STEP;
    let remaining = STEP;
    while (remaining > 1e-9 && !lab.done) {
      const leg = lab.route[lab.leg];
      const dt = Math.min(remaining, (leg.length - lab.offset) / 4);
      lab.elapsed += dt;
      lab.offset += dt * 4;
      lab.distance += dt * 4;
      const t = Math.min(1, lab.offset / leg.length);
      lab.x = leg.a[0] + (leg.b[0] - leg.a[0]) * t;
      lab.z = leg.a[1] + (leg.b[1] - leg.a[1]) * t;
      lab.heading = Math.atan2(leg.b[0] - leg.a[0], leg.b[1] - leg.a[1]);
      lab.working = leg.work;
      if (dt > 1e-9) water(lab, dt);
      remaining -= dt;
      if (leg.length - lab.offset < 1e-8) {
        lab.offset = 0;
        lab.leg++;
        lab.done = lab.leg === lab.route.length;
        lab.working = lab.route[lab.leg]?.work ?? false;
        if (!lab.working) stopFlow(lab);
        if (lab.done) lab.running = false;
      }
    }
  }
}

export type Reading = { device_id: string; metric: string; value: number; observed_at: string; source: string };
export function readingState(r: Reading, id: string, metric: string, now: number) {
  const age = (now - Date.parse(r.observed_at)) / 3600000;
  if (!Number.isFinite(age) || age < 0 || !Number.isFinite(r.value) || r.device_id !== id || r.metric !== metric || !r.source)
    return 'invalid';
  const kind = r.source.split(':')[0];
  const ttl = kind === 'manual' ? 72 : kind === 'lorawan' || kind === 'agroguard' ? 6 : 24;
  return age > ttl ? 'stale' : 'recent';
}
