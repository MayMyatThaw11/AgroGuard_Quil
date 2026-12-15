import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { SCREEN } from '../../lib/farmview/profile.ts';
import { NEIGHBOURHOOD_HALF_KM, heightAt, padBlend, ringDistance, slopeStats, type Heightfield, type Rings } from '../../lib/farmview/terrain.ts';
import type { BBox } from '../../lib/fieldsim/imagery.ts';
import type { LocalFrame, XZ } from '../../lib/fieldsim/localFrame.ts';
import { loadDem, stitchImagery, type Imagery } from './groundData.ts';

export type GroundStatus = 'loading' | 'ready' | 'flat';
export type PatchKey = 'far' | 'neighbourhood' | 'farm';

export interface Patch {
  key: PatchKey;
  geometry: THREE.BufferGeometry;
  texture: THREE.Texture | null;
  order: number;
}

export interface Pad {
  ring: XZ[];
  height: number;
}

export interface Ground {
  status: GroundStatus;
  steep: boolean;
  dem: { near: Heightfield | null; far: Heightfield | null };
  patches: Patch[];
  groundAt: (x: number, z: number) => number;
  padHeights: number[];
  imageryFailed: boolean;
  pending: boolean;
  partial: boolean;
  zoom: number | null;
}

const SEGMENTS: Record<PatchKey, number> = { far: 96, neighbourhood: 128, farm: 96 };
const IMAGERY_TILES: Record<PatchKey, number> = { far: 9, neighbourhood: 16, farm: 25 };
const DEM_TILES = { far: 9, neighbourhood: 9 };
const PAD_FALLOFF_M = 45;
const PAD_SINK_M = 0.08;
const ORDER: Record<PatchKey, number> = { far: 0, neighbourhood: 1, farm: 2 };

const flatGround = (): Ground => ({ status: 'loading', steep: false, dem: { near: null, far: null }, patches: [], groundAt: () => 0, padHeights: [], imageryFailed: false, pending: true, partial: false, zoom: null });

function patchGeometry(corners: [XZ, XZ], segments: number, groundAt: (x: number, z: number) => number, inset?: [XZ, XZ]): THREE.BufferGeometry {
  const [nw, se] = corners;
  const width = se[0] - nw[0];
  const depth = se[1] - nw[1];
  const side = segments + 1;
  const positions = new Float32Array(side * side * 3);
  const uvs = new Float32Array(side * side * 2);
  for (let j = 0; j < side; j += 1) {
    for (let i = 0; i < side; i += 1) {
      const x = nw[0] + (width * i) / segments;
      const z = nw[1] + (depth * j) / segments;
      const k = j * side + i;
      positions.set([x, groundAt(x, z), z], k * 3);
      uvs.set([i / segments, 1 - j / segments], k * 2);
    }
  }
  const index: number[] = [];
  for (let j = 0; j < segments; j += 1) {
    for (let i = 0; i < segments; i += 1) {
      const a = j * side + i;
      const b = (j + 1) * side + i;
      const c = a + 1;
      const e = b + 1;
      if (inset && positions[a*3] >= inset[0][0] && positions[a*3+2] >= inset[0][1] &&
          positions[e*3] <= inset[1][0] && positions[e*3+2] <= inset[1][1]) continue;
      index.push(a, b, c, c, b, e);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function cornersOf(box: BBox, frame: LocalFrame): [XZ, XZ] {
  return [frame.toLocal(box.maxLat, box.minLon), frame.toLocal(box.minLat, box.maxLon)];
}

function ground(frame: LocalFrame, dem: { near: Heightfield | null; far: Heightfield | null }, pads: XZ[][], flatten: boolean): Pick<Ground, 'groundAt' | 'padHeights'> {
  const sample = (x: number, z: number): number | null => {
    const { lat, lon } = frame.toGeo(x, z);
    return (dem.near ? heightAt(dem.near, lat, lon) : null) ?? (dem.far ? heightAt(dem.far, lat, lon) : null);
  };
  const origin = sample(0, 0) ?? 0;
  const centre = (ring: XZ[]): XZ => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  const list: Pad[] = pads.map((ring) => {
    const [cx, cz] = centre(ring);
    return { ring, height: (sample(cx, cz) ?? origin) - origin };
  });
  const groundAt = (x: number, z: number): number => {
    const raw = sample(x, z);
    if (raw === null) return 0;
    let y = raw - origin;
    if (!flatten) return y;
    let nearest: Pad | null = null;
    let best = Infinity;
    for (const pad of list) {
      const d = ringDistance(x, z, pad.ring);
      if (d < best) {
        best = d;
        nearest = pad;
      }
    }
    return nearest ? padBlend(y, best, nearest.height - PAD_SINK_M, PAD_FALLOFF_M) : y;
  };
  return { groundAt, padHeights: list.map((p) => p.height) };
}

type TileState = {
  key: string;
  dem?: Ground['dem'];
  imagery: Partial<Record<PatchKey, Imagery | null>>;
};

export function useGround(frame: LocalFrame | null, rings: Rings | null, pads: XZ[][], simulate: boolean): Ground {
  const [tiles, setTiles] = useState<TileState>({ key: '', imagery: {} });
  const key = frame && rings ? JSON.stringify([frame.origin, rings]) : '';
  useEffect(() => {
    if (!frame || !rings) return;
    let alive = true;
    const textures: THREE.Texture[] = [];
    setTiles({ key, imagery: {} });
    const load = async (name: PatchKey) => {
      const image = await stitchImagery(rings[name], IMAGERY_TILES[name], frame.toLocal).catch(() => null);
      if (!alive) {
        image?.texture.dispose();
        return;
      }
      if (image) textures.push(image.texture);
      setTiles(prev => ({ ...prev, imagery: { ...prev.imagery, [name]: image } }));
    };
    void load('farm');
    const near = loadDem(rings.neighbourhood, DEM_TILES.neighbourhood).catch(() => null);
    const far = loadDem(rings.far, DEM_TILES.far).catch(() => null);
    void load('neighbourhood');
    void load('far');
    Promise.all([near, far]).then(([near, far]) => {
      if (alive) setTiles(prev => ({ ...prev, dem: { near, far } }));
    });
    return () => {
      alive = false;
      textures.forEach(texture => texture.dispose());
    };
  }, [frame, rings, key]);

  const surface = useMemo(() => {
    if (!frame || !tiles.dem || tiles.key !== key) return null;
    const field = tiles.dem.near ?? tiles.dem.far;
    const slope = field ? slopeStats(field, frame.origin.lat, frame.origin.lon, NEIGHBOURHOOD_HALF_KM * 1000) : null;
    const steep = slope !== null && slope.p90Deg >= SCREEN.hillyDeg;
    return { steep, ...ground(frame, tiles.dem, pads, simulate) };
  }, [tiles.dem, tiles.key, key, frame, pads, simulate]);

  const state = useMemo<Ground>(() => {
    if (!frame || !rings || !surface || !tiles.dem) return flatGround();
    const { imagery, dem } = tiles;
    const keys: PatchKey[] = ['far'];
    if (imagery.neighbourhood && imagery.neighbourhood.zoom > (imagery.far?.zoom ?? 0)) keys.push('neighbourhood');
    if (imagery.farm && imagery.farm.zoom > (imagery[keys[keys.length - 1]]?.zoom ?? 0)) keys.push('farm');
    const bounds = (name: PatchKey) => imagery[name]?.corners ?? cornersOf(rings[name], frame);
    const patches = keys.map((name, index) => {
      const next = keys[index + 1];
      return {
        key: name, order: ORDER[name], texture: imagery[name]?.texture ?? null,
        geometry: patchGeometry(bounds(name), SEGMENTS[name], surface.groundAt, next ? bounds(next) : undefined),
      };
    });
    const zoom = imagery[keys[keys.length - 1]]?.zoom ?? null;
    const pending = Object.keys(imagery).length !== 3;
    return {
      ...surface, status: dem.near || dem.far ? 'ready' : 'flat', dem, patches, zoom,
      imageryFailed: !pending && zoom === null, pending,
      partial: !pending && (!imagery.farm || !imagery.neighbourhood || !imagery.far || !dem.near || !dem.far),
    };
  }, [tiles, frame, rings, surface]);
  useEffect(() => () => state.patches.forEach(p => p.geometry.dispose()), [state.patches]);
  return state;
}
