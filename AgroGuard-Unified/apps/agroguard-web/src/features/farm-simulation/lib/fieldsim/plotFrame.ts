import type { XZ } from './localFrame.ts';

export function plotFrame(fields: XZ[][]) {
  const [a, b] = fields[0];
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const aligned = fields.map(ring => ring.map(([x, z]): XZ => [x * cos + z * sin, z * cos - x * sin]));
  const points = aligned.flat();
  const xs = points.map(([x]) => x);
  const zs = points.map(([, z]) => z);
  const width = Math.max(...xs) - Math.min(...xs);
  const depth = Math.max(...zs) - Math.min(...zs);
  const x = Math.min(...xs) + width / 2;
  const z = Math.min(...zs) + depth / 2;
  const unit = 108 / Math.max(width, depth, 1);
  return {
    angle, unit,
    cx: x * cos - z * sin, cz: x * sin + z * cos,
    halfWidth: width * unit / 2, halfDepth: depth * unit / 2,
    rings: aligned.map(ring => [...ring, ring[0]].map(([u, v]): XZ => [(u - x) * unit, (v - z) * unit])),
  };
}
