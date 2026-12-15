import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getFarmMap } from '../../src/features/farm-simulation/lib/farmmap/farmMapData.ts';
import { fieldsOf } from '../../src/features/farm-simulation/lib/farmmap/farmMapGeometry.ts';
import { fromExample } from '../../src/features/farm-simulation/lib/farmview/farmTarget.ts';
import { captureOmt } from '../../src/features/farm-simulation/lib/farmview/captureOmt.ts';
import { ringPlan } from '../../src/features/farm-simulation/lib/farmview/terrain.ts';
import { localFrame, ringArea } from '../../src/features/farm-simulation/lib/fieldsim/localFrame.ts';
import { plotFrame } from '../../src/features/farm-simulation/lib/fieldsim/plotFrame.ts';
import { tilesFor } from '../../src/features/farm-simulation/lib/fieldsim/imagery.ts';
import { stitchImagery } from '../../src/features/farm-simulation/components/fieldsim/groundData.ts';

const data = getFarmMap();
const tea = data.farmById['AQ-MM-0121'];
const rice = data.farmById['AQ-MM-0041'];

test('generated plots fit the rotated perimeter without moving their geographic vertices or overlapping', () => {
  for (const count of [1, 2, 3, 7, 12]) {
    const farm = { ...tea, fieldsN: count, area: 12, id: 'test-' + (8000 + count), bearing: count * 29 };
    const target = fromExample(farm);
    const frame = localFrame(target.fields.flatMap(f => f.ring))!;
    const rings = target.fields.map(f => f.ring.slice(0, -1).map(([lat, lon]) => frame.toLocal(lat, lon)));
    const { rings: plots, cx, cz, unit, angle, halfWidth, halfDepth } = plotFrame(rings);
    assert.equal(plots.length, count);
    const boxes = plots.map((points, i) => {
      assert.ok(Math.abs(ringArea(rings[i]) / 10000 - fieldsOf(farm).fields[i].area) < 0.01);
      points.slice(0, -1).forEach(([u, v], j) => {
        assert.ok(Math.abs(u) <= halfWidth + 1e-6 && Math.abs(v) <= halfDepth + 1e-6);
        const x = cx + (u * Math.cos(angle) - v * Math.sin(angle)) / unit;
        const z = cz + (u * Math.sin(angle) + v * Math.cos(angle)) / unit;
        assert.ok(Math.hypot(x - rings[i][j][0], z - rings[i][j][1]) < 1e-6);
      });
      const xs = points.map(([x]) => x);
      const zs = points.map(([, z]) => z);
      assert.ok(Math.abs(points[0][1] - points[1][1]) < 0.25);
      return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...zs), b: Math.max(...zs) };
    });
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b =>
      assert.ok(a.r < b.l || b.r < a.l || a.b < b.t || b.b < a.t)));
  }
});

test('mapped outlines preserve OSM vertices and the tile plan follows each farm', () => {
  assert.ok(rice.osm);
  const traced = fromExample(rice);
  assert.deepEqual(traced.fields[0].ring, rice.osm.ring.map(([lon, lat]) => [lat, lon]));
  const locations = [traced, fromExample(tea)].map(target => {
    const plan = tilesFor(ringPlan(target.bbox, target.centre).farm, 25);
    assert.ok(plan.tiles.length <= 25);
    assert.ok(plan.west < target.centre.lon && plan.east > target.centre.lon);
    assert.ok(plan.south < target.centre.lat && plan.north > target.centre.lat);
    return plan.tiles;
  });
  assert.notDeepEqual(locations[0], locations[1]);
});

test('a map removed during capture clears pending listeners without querying its destroyed style', async () => {
  const listeners = new Map<string, () => void>();
  let reads = 0;
  const map = {
    on: (event: string, fn: () => void) => listeners.set(event, fn),
    off: (event: string) => listeners.delete(event),
    jumpTo() {}, triggerRepaint() {},
    querySourceFeatures() { reads++; return []; },
  };
  const pending = captureOmt(map as unknown as Parameters<typeof captureOmt>[0], { lat: tea.lat, lon: tea.lon }, 50);
  listeners.get('remove')!();
  assert.deepEqual(await pending, { features: [], partial: true });
  assert.equal(reads, 0);
  assert.equal(listeners.size, 0);
});

test('missing or placeholder corner tiles retry a lower zoom and outages finish with no invented image', async () => {
  const box = ringPlan(fromExample(tea).bbox, tea).farm;
  const top = tilesFor(box, 25);
  const frame = localFrame(fromExample(tea).fields[0].ring)!;
  const rgba = new Uint8ClampedArray(32 * 32 * 4).map((_, i) => i % 256);
  const original = Object.getOwnPropertyDescriptors(globalThis);
  try {
    class Tile {
      bad = false;
      onload?: () => void;
      onerror?: () => void;
      set src(url: string) {
        this.bad = url.endsWith('/' + top.z + '/' + top.y0 + '/' + top.x0);
        queueMicrotask(() => this.onload?.());
      }
    }
    Object.assign(globalThis, { Image: Tile, document: { createElement: () => {
      let bad = false;
      return { getContext: () => ({
        drawImage(img: Tile) { bad = img.bad; },
        getImageData: () => ({ data: bad ? new Uint8ClampedArray(rgba.length) : rgba }),
      }) };
    } } });
    const image = await stitchImagery(box, 25, frame.toLocal);
    assert.equal(image?.zoom, top.z - 1);
    image?.texture.dispose();
    Object.assign(globalThis, { Image: class {
      onerror?: () => void;
      set src(_url: string) { queueMicrotask(() => this.onerror?.()); }
    } });
    assert.equal(await stitchImagery(ringPlan(fromExample(rice).bbox, rice).farm, 25, frame.toLocal), null);
  } finally {
    for (const key of ['Image', 'document']) {
      if (original[key]) Object.defineProperty(globalThis, key, original[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
