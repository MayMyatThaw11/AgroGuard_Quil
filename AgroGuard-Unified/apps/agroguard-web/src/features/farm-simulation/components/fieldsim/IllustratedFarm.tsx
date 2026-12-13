import React, { useEffect, useMemo } from 'react';
import * as T from 'three';
import { useFrame } from '@react-three/fiber';
import type { XZ } from '../../lib/fieldsim/localFrame.ts';
import { centroid } from '../../lib/farmview/annotations.ts';

type FarmArt = { id: string; crop: string; rings: XZ[][]; selected: number; color: string };
function build(farm: FarmArt) {
  const { selected, color } = farm;
  const all = farm.rings.flat(),
    x = all.map((p) => p[0]),
    z = all.map((p) => p[1]);
  const cx = (Math.max(...x) + Math.min(...x)) / 2,
    cz = (Math.max(...z) + Math.min(...z)) / 2;
  const span = Math.max(Math.max(...x) - Math.min(...x), Math.max(...z) - Math.min(...z), 1),
    unit = 108 / span;
  const rings = farm.rings.map((r) => [...r, r[0]].map(([x, z]) => [(x - cx) * unit, (z - cz) * unit]));
  let seed = Number(farm.id.slice(-4)) + 442;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const scene = new T.Group();
  scene.position.set(cx, 0, cz);
  scene.scale.setScalar(1 / unit);
  const ground = (x: number, z: number) =>
    Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - 82) *
    (0.14 + 0.13 * Math.sin(x * 0.027 + z * 0.034) + 0.045 * Math.cos(z * 0.11) + 0.08 * Math.sin(x * 0.048 - z * 0.057));
  const terrain = new T.PlaneGeometry(1700, 1700, 184, 184);
  terrain.rotateX(-Math.PI / 2);
  const pts = terrain.attributes.position;
  for (let j = 0; j < pts.count; j++) pts.setY(j, ground(pts.getX(j), pts.getZ(j)) - 0.15);
  terrain.computeVertexNormals();
  const tex = document.createElement('canvas');
  tex.width = tex.height = 1024;
  const ctx = tex.getContext('2d')!;
  ctx.fillStyle = '#849455';
  ctx.fillRect(0, 0, 1024, 1024);
  for (let j = 0; j < 480; j++) {
    ctx.fillStyle = ['#829450', '#98a255', '#83954d', '#a6a65e', '#9eaa69', '#718a48', '#728d53'][j % 7];
    ctx.fillRect(rand() * 1024, rand() * 1024, rand() * 140 + 30, rand() * 86 + 28);
  }
  for (let j = 0; j < 65000; j++) {
    ctx.fillStyle = rand() < 0.5 ? '#fbfdb726' : '#17391924';
    ctx.fillRect(rand() * 1024, rand() * 1024, 2, 2);
  }
  const texture = new T.CanvasTexture(tex);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(6, 6);
  texture.colorSpace = T.SRGBColorSpace;
  const land = new T.Mesh(terrain, new T.MeshStandardMaterial({ map: texture }));
  land.receiveShadow = true;
  scene.add(land);
  const shapes = {
    cube: new T.BoxGeometry(),
    leaf: new T.IcosahedronGeometry(1, 1),
    rock: new T.DodecahedronGeometry(1),
    cylinder: new T.CylinderGeometry(1, 1, 1, 6),
  };
  type Shape = keyof typeof shapes;
  const batches: Partial<Record<Shape, [T.Matrix4, T.Color][]>> = {},
    obj = new T.Object3D();
  function add(k: Shape, color: number, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rz = 0) {
    obj.position.set(x, y, z);
    obj.rotation.set(0, ry, rz);
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    (batches[k] ??= []).push([obj.matrix.clone(), new T.Color(color)]);
  }
  const tree = (x: number, z: number, s: number) => {
    let y = ground(x, z);
    add('cylinder', 0x68482b, x, y + 2 * s, z, 0.26 * s, 5 * s, 0.26 * s);
    for (let k = 0; k < 4; k++) {
      let a = k * 2;
      add(
        'rock',
        [0x335832, 0x426431, 0x527b3e, 0x61833c][k],
        x + Math.cos(a) * s,
        y + (4 + k * 0.71) * s,
        z + Math.sin(a) * s,
        2.3 * s,
        (2 + rand()) * s,
        2.2 * s,
        rand() * 6,
      );
    }
  };
  for (let j = 0; j < 650; j++) {
    let x = (rand() - 0.5) * 840,
      z = (rand() - 0.5) * 840;
    if (Math.max(Math.abs(x), Math.abs(z)) > 91) tree(x, z, 1.4 + rand() * 2);
  }
  for (let j = 0; j < 142; j++) {
    let t = (rand() - 0.5) * 158;
    let edge = j % 2 ? 1 : -1;
    let across = edge * (68 + rand() * 12);
    if (j % 3) tree(t, across, 0.55 + rand() * 0.8);
    else tree(across, t, 0.5 + rand() * 0.8);
  }
  add('cube', 0xc4aa72, 0, -0.09, -61, 169, 0.19, 4);
  add('cube', 0xc9b785, -60, -0.08, 0, 3, 0.18, 166);
  add('cube', 0x658e86, 60, -0.09, 0, 4, 0.17, 166);
  for (let i = 0; i < 4; i++) {
    let x = -46 + i * 25,
      z = -68 - rand() * 5;
    add('cube', 0xf4dfbb, x, 2, z, 11, 4, 7);
    for (let v of [-1, 1]) add('cube', i % 2 ? 0x93756a : 0xb25b3e, x + v * 3, 5, z, 6.8, 0.54, 8.5, 0, -v * 0.4);
    for (let q of [-3, 0, 3]) add('cube', 0x34382f, x + q, 1.75, z + 3.51, 1.5, q ? 1.5 : 3.5, 0.3);
  }
  const fields: T.Mesh[] = [],
    borders: T.Group[] = [];
  for (const [i, ring] of rings.entries()) {
    const path = new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z)));
    const mesh = new T.Mesh(
      new T.ShapeGeometry(path),
      new T.MeshStandardMaterial({ color: farm.crop === 'rice' ? 0x899a57 : 0x846737, side: T.DoubleSide }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.03;
    mesh.receiveShadow = true;
    scene.add(mesh);
    fields.push(mesh);
    const border = new T.Group();
    scene.add(border);
    borders.push(border);
    border.visible = i === selected;
    const mat = new T.MeshBasicMaterial({ color: color });
    const xx = ring.map((p) => p[0]);
    let min = Math.min(...xx),
      max = Math.max(...xx);
    const tea = ['tea', 'coffee', 'palm', 'fruit'].includes(farm.crop),
      gap = tea ? 2.05 : 1.22;
    for (let x = min + gap * 0.6; x < max - 0.52; x += gap) {
      let hits = [];
      for (let j = 1; j < ring.length; j++) {
        const [a, b] = ring[j - 1],
          [c, d] = ring[j];
        if ((a <= x && c > x) || (c <= x && a > x)) hits.push(b + ((x - a) * (d - b)) / (c - a));
      }
      hits.sort((a, b) => a - b);
      for (let n = 0; n + 1 < hits.length; n += 2)
        for (let z = hits[n] + 0.75; z < hits[n + 1] - 0.45; z += tea ? 1.24 : 0.98) {
          let h = tea ? 0.87 + rand() * 0.41 : 0.44 + rand() * 0.25;
          let color = tea
            ? [0x456b28, 0x527d28, 0x61882f, 0x52762c, 0x679235]
            : [0x9ca936, 0x94aa39, 0xa1af39, 0x8b9b30, 0xacb746];
          add('rock', color[Math.floor(rand() * 5)], x + rand() * 0.14, h * 0.54, z, tea ? 0.91 : 0.53, h, 0.84, rand() * 0.5);
        }
    }
    for (let j = 1; j < ring.length; j++) {
      let [x, z] = ring[j - 1],
        [a, b] = ring[j],
        len = Math.hypot(a - x, b - z),
        angle = -Math.atan2(b - z, a - x);
      add('cube', 0x877943, (a + x) / 2, 0.14, (b + z) / 2, len, 0.4, 0.82, angle);
      const line = new T.Mesh(shapes.cube, mat);
      line.position.set((a + x) / 2, 1.72, (b + z) / 2);
      line.rotation.y = angle;
      line.scale.set(len + 0.16, 0.22, 0.48);
      border.add(line);
    }
  }
  for (const [k, items] of Object.entries(batches)) {
    const mesh = new T.InstancedMesh(shapes[k as Shape], new T.MeshStandardMaterial({ flatShading: true }), items.length);
    items.forEach(([m, c], j) => {
      mesh.setMatrixAt(j, m);
      mesh.setColorAt(j, c);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }

  for (const geometry of Object.values(shapes))
    if (!scene.children.some((m) => m instanceof T.Mesh && m.geometry === geometry)) geometry.dispose();
  return { scene, fields, texture, unit };
}

export function IllustratedFarm({
  farm,
  pin,
  pick,
}: {
  farm: FarmArt;
  pin: React.RefObject<HTMLSpanElement | null>;
  pick: (index: number) => void;
}) {
  const { scene, fields, texture, unit } = useMemo(() => build(farm), [farm]);
  useEffect(
    () => () => {
      scene.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose();
          o.material.dispose();
          if (o instanceof T.InstancedMesh) o.dispose();
        }
      });
      texture.dispose();
    },
    [scene, texture],
  );
  const [x, z] = useMemo(() => centroid(farm.rings[farm.selected]), [farm]);
  const point = useMemo(() => new T.Vector3(), []);
  useFrame(({ camera, size }) => {
    if (!pin.current) return;
    point.set(x, 3 / unit, z).project(camera);
    pin.current.hidden = Math.abs(point.z) > 1;
    pin.current.style.transform = `translate(${((1 + point.x) * size.width) / 2}px,${((1 - point.y) * size.height) / 2}px) translate(-50%,-50%)`;
  });
  return (
    <>
      <primitive
        object={scene}
        onClick={(event: import('@react-three/fiber').ThreeEvent<MouseEvent>) => {
          if (event.delta > 4) return;
          const idx = event.intersections.map((hit) => fields.indexOf(hit.object as T.Mesh)).find((i) => i >= 0);
          if (idx !== undefined && idx !== farm.selected) pick(idx);
        }}
      />
    </>
  );
}
