import React, { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { resample } from '../../lib/farmview/neighbourhood.ts';
import type { XZ } from '../../lib/fieldsim/localFrame.ts';

type Surface = {
  ring: XZ[];
  groundAt: (x: number, z: number) => number;
  active: boolean;
  color: string;
};

export function FieldSurface({ ring, groundAt, active, color }: Surface) {
  const points = useMemo(
    () => resample([...ring, ring[0]], 3).map(([x, z]) => [x, groundAt(x, z) + 0.7, z] as [number, number, number]),
    [ring, groundAt],
  );
  return (
    <>
      <Line points={points} lineWidth={active ? 5 : 3} color="#162e26" transparent opacity={0.8} depthWrite={false} />
      <Line points={points} lineWidth={active ? 3 : 1.4} color={active ? color : '#fff4cf'} transparent depthWrite={false} renderOrder={1} />
    </>
  );
}
