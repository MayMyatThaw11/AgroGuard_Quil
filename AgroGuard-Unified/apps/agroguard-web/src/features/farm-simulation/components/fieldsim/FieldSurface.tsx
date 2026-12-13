import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { resample } from '../../lib/farmview/neighbourhood.ts';
import { plantGrid, ringArea, type XZ } from '../../lib/fieldsim/localFrame.ts';
import { shapeOf } from './fieldKit.ts';

type Surface = {
  ring: XZ[];
  groundAt: (x: number, z: number) => number;
  active: boolean;
  color: string;
  crop?: string | null;
  onPick: () => void;
};

export function FieldSurface({ ring, groundAt, active, color, crop, onPick }: Surface) {
  const points = useMemo(
    () => resample([...ring, ring[0]], 3).map(([x, z]) => [x, groundAt(x, z) + 0.7, z] as [number, number, number]),
    [ring, groundAt],
  );
  const shape = useMemo(() => shapeOf(ring), [ring]);
  const canopy = useRef<THREE.InstancedMesh>(null);
  const spacing = Math.max(1.6, Math.sqrt(ringArea(ring) / (active ? 900 : 180)));
  const plants = useMemo(
    () => (crop && /^(tea|coffee|veg|fruit)$/.test(crop) ? plantGrid(ring, spacing) : []),
    [ring, spacing, crop],
  );
  useLayoutEffect(() => {
    const mesh = canopy.current;
    if (!mesh) return;
    const plant = new THREE.Object3D();
    const leaf = new THREE.Color();
    plants.forEach(([x, z], i) => {
      const variation = ((i * 311) % 113) / 113;
      plant.scale.set(spacing * 0.36, 0.55 + variation * 0.21, spacing * 0.62);
      plant.position.set(x, groundAt(x, z) + 0.43, z);
      plant.rotation.y = variation * 0.3;
      plant.updateMatrix();
      mesh.setMatrixAt(i, plant.matrix);
      mesh.setColorAt(i, leaf.setHSL(0.23 + variation * 0.055, 0.39, 0.28 + variation * 0.14));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [plants, spacing, groundAt]);
  return (
    <>
      <Line points={points} lineWidth={active ? 2.5 : 1.4} color={active ? color : '#e3d6b2'} />
      {plants.length > 0 && (
        <instancedMesh ref={canopy} args={[undefined, undefined, plants.length]} receiveShadow>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial flatShading roughness={1} />
        </instancedMesh>
      )}
      {!active && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, groundAt(...ring[0]), 0]}
          onClick={(event) => {
            if (event.delta < 4) onPick();
          }}
        >
          <shapeGeometry args={[shape]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
    </>
  );
}
