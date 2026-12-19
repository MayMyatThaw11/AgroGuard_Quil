import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { advance, dividePasses, makeLab, type Leg, pauseLab, seekLab, type Lab } from '../../lib/farmview/fieldLab.ts';
import { inside, type XZ } from '../../lib/fieldsim/localFrame.ts';
import { resample } from '../../lib/farmview/neighbourhood.ts';
import { useT } from '../../lib/i18n.ts';
import { FarmMark } from '../FarmMark.tsx';

type Flight = { selected: boolean; lab: Lab; ring: XZ[]; groundAt: (x: number, z: number) => number; size: number };
const arms = [-1, 1].flatMap((x) => [-1, 1].map((z) => [x, z]));
const drops = 80;

export function Equipment({ selected, lab, ring, groundAt, size }: Flight) {
  const drone = useRef<THREE.Group>(null);
  const mist = useRef<THREE.Points>(null);
  const spray = useMemo(() => new Float32Array(drops * 3), []);
  const scale = Math.min(5, Math.max(0.9, size / 48));
  const height = 4 * scale;
  const track = useMemo(
    () =>
      lab.route.flatMap((leg) => {
        if (!leg.work) return [];
        const pass = resample([leg.a, leg.b], 3).map(([x, z]) => [x, groundAt(x, z) + 1.5, z] as [number, number, number]);
        return pass.slice(1).flatMap((end, i) => [pass[i], end]);
      }),
    [lab, groundAt],
  );
  useFrame((_, delta) => {
    if (!drone.current || !mist.current) return;
    if (document.hidden) pauseLab(lab);
    advance(lab, delta);
    const { x, z, heading, flow, elapsed } = lab;
    const y = groundAt(x, z) + height;
    drone.current.position.set(x, y, z);
    drone.current.rotation.y = heading;
    mist.current.visible = flow > 0;
    if (!mist.current.visible) return;
    for (let i = 0; i < drops; i++) {
      const u = (elapsed * 1.8 + i / drops) % 1;
      const radius = scale * u * (0.4 + (0.8 * (i % 7)) / 7);
      const dx = x + Math.sin(i * 137.5) * radius,
        dz = z + Math.cos(i * 137.5) * radius;
      const valid = inside([dx, dz], ring);
      spray.set([valid ? dx : x, y - height * u, valid ? dz : z], i * 3);
    }
    mist.current.geometry.attributes.position.needsUpdate = true;
  });
  return (
    <>
      <Line segments points={track} color={selected ? '#afffd2' : '#e3ede9'} transparent opacity={selected ? 1 : 0.52} lineWidth={selected ? 2.5 : 1.5} />
      <group ref={drone} scale={scale}>
        <mesh castShadow>
          <boxGeometry args={[1.35, 0.58, 1.65]} />
          <meshStandardMaterial color={selected ? '#ed9828' : '#d7dfdc'} />
        </mesh>
        <mesh position={[0, -0.35, 0]}>
          <boxGeometry args={[1, 0.44, 1.24]} />
          <meshStandardMaterial color="#c5edf3" />
        </mesh>
        <mesh position={[0, 0, 0.86]}>
          <boxGeometry args={[0.74, 0.2, 0.12]} />
          <meshBasicMaterial color="#fff6b7" />
        </mesh>
        {arms.map(([x, z]) => (
          <group key={x + ',' + z}>
            <mesh position={[x * 0.77, 0, z * 0.77]} rotation={[0, (x * z * Math.PI) / 4, 0]}>
              <boxGeometry args={[0.2, 0.16, 2.25]} />
              <meshStandardMaterial color="#273632" />
            </mesh>
            <mesh position={[x * 1.54, 0.08, z * 1.54]}>
              <cylinderGeometry args={[0.24, 0.2, 0.4, 10]} />
              <meshStandardMaterial color="#dfece7" />
            </mesh>
            <mesh position={[x * 1.54, 0.31, z * 1.54]}>
              <cylinderGeometry args={[1, 1, 0.05, 24]} />
              <meshBasicMaterial color="#172832" transparent opacity={0.72} />
            </mesh>
          </group>
        ))}
      </group>
      <points ref={mist} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[spray, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#9ceaff" size={0.21 * scale} transparent opacity={0.85} depthWrite={false} />
      </points>
    </>
  );
}

type Player = { dock: HTMLDivElement | null; disabled: boolean };
type Controls = Player & { index: number; select: (i: number) => void; fleet: Lab[]; route: Leg[]; configure: (next: Lab[]) => void };
export function FlightControls({ index, select, fleet, route, configure, ...player }: Controls) {
  const t = useT();
  const [count, setCount] = useState(fleet.length);
  const [capacity, setCapacity] = useState(fleet[0].capacity);
  const lab = fleet[index] ?? fleet[0];
  const reset = () => {
    const parts = dividePasses(route, count);
    if (!parts.length) return;
    select(0);
    configure(parts.map(part => makeLab(part, capacity)));
  };
  return (
    <div className="fv-flight">
      <div className="fv-fleet">
        <label>{t('fieldLab.fleet')}
          <select value={count} onChange={e => setCount(Number(e.target.value))}>
            {[1, 2, 3, 4].filter(n => dividePasses(route, n).length).map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>L
          <select aria-label="L" value={capacity} onChange={e => setCapacity(e.target.value === '8' ? 8 : 20)}>
            <option>8</option><option>20</option>
          </select>
        </label>
        <button type="button" disabled={player.disabled} onClick={reset}>
          <RotateCcw size={14} /> {t('fieldLab.replay')}
        </button>
      </div>
      {(count !== fleet.length || capacity !== fleet[0].capacity) &&
        <small role="status">{t('fieldLab.pending')}</small>}
      {fleet.length > 1 && <div className="fv-fleet">
        <div role="group" className="fv-units" aria-label={t('fieldLab.fleet')}>
          {fleet.map((_, i) => <button key={i} type="button" aria-pressed={i === index}
            onClick={() => select(i)}>D{i + 1}</button>)}
        </div>
        <div className="fv-all"><span>{t('fieldLab.all')}</span>
        <button type="button" disabled={player.disabled} aria-label={t('fieldLab.play') + ' · ' + t('fieldLab.all')}
          onClick={() => fleet.forEach(d => { if (!d.done) d.running = true; })}><Play size={14} /></button>
        <button type="button" aria-label={t('farmMap.sim.pause') + ' · ' + t('fieldLab.all')}
          onClick={() => fleet.forEach(pauseLab)}><Pause size={14} /></button></div>
      </div>}
      <UnitControls key={index + '-' + fleet.length + '-' + lab.capacity} lab={lab} {...player} />
    </div>
  );
}

function UnitControls({ lab, dock, disabled }: Player & { lab: Lab }) {
  const t = useT();
  const [state, setState] = useState(() => ({ ...lab }));
  useEffect(() => {
    const stop = () => {
      pauseLab(lab);
      setState({ ...lab });
    };
    if (disabled) stop();
    else setState({ ...lab });
    const timer = window.setInterval(() => setState((prev) => (prev.running || lab.running ? { ...lab } : prev)), 120);
    document.addEventListener('visibilitychange', stop);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [lab, disabled]);
  const update = (changes: Partial<Lab>) => {
    Object.assign(lab, changes);
    advance(lab, 0);
    setState({ ...lab });
  };
  const progress = Math.min(100, (100 * state.distance) / state.total);
  const stopped = !state.online || state.tank <= 0;
  return (
    <div className="fv-flight">
      <b>
        <FarmMark name="drone" size={17} />
        {t('fieldLab.simulation')} · {state.tank.toFixed(2)} / {lab.capacity} L
      </b>
      {dock &&
        createPortal(
          <div className="fv-play">
            <button
              className="aq-btn aq-btn-primary"
              disabled={disabled || state.done}
              type="button"
              onClick={() => update({ running: !lab.running })}
            >
              {state.running ? <Pause size={15} /> : <Play size={15} />}
              {t(state.running ? 'farmMap.sim.pause' : 'fieldLab.play')}
            </button>
            <input
              type="range"
              aria-label={t('fieldLab.route')}
              value={Math.round(progress * 10)}
              min="0"
              max="1000"
              onChange={(e) => {
                seekLab(lab, Number(e.target.value) / 1000);
                setState({ ...lab });
              }}
            />
            <output>{progress.toFixed(0)}%</output>
            <button
              className="aq-icon-btn"
              type="button"
              disabled={disabled}
              title={t('fieldLab.replay')}
              aria-label={t('fieldLab.replay')}
              onClick={() => update({ ...makeLab(lab.route, lab.capacity), goal: lab.goal, rate: lab.rate, online: lab.online, running: true })}
            >
              <RotateCcw size={16} />
            </button>
          </div>,
          dock,
        )}
      <label className="fv-line">
        <input type="checkbox" checked={state.spray} onChange={(e) => update({ spray: e.target.checked })} />
        {t('fieldLab.water')}
        <output>{state.flow.toFixed(2)} L/min</output>
      </label>
      {stopped && <strong role="status">{t('fieldLab.hold')}</strong>}
      <details>
        <summary>
          PID · {t('fieldLab.flow')} · {state.goal.toFixed(1)} L/min
        </summary>
        <div>
          <span>{t('fieldLab.preview')}</span>
          <div className="fv-line">
            <select
              aria-label={t('farmMap.sim.speed')}
              value={state.rate}
              onChange={(e) => update({ rate: Number(e.target.value) })}
            >
              {[1, 4, 16].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
            <output>{Math.floor(state.elapsed)} s</output>
          </div>
          <label>
            <span className="fv-line">
              {t('fieldLab.flow')}
              <output>{state.goal.toFixed(1)} L/min</output>
            </span>
            <input
              type="range"
              min=".2"
              max="2"
              step=".1"
              value={state.goal}
              onChange={(e) => update({ goal: Number(e.target.value) })}
            />
          </label>
          <div className="fv-line">
            PID{' '}
            <output>
              {(state.drive * 100).toFixed(0)}% · Σ {state.used.toFixed(2)} L
            </output>
          </div>
          <button className="aq-btn aq-btn-secondary" type="button" onClick={() => update({ online: !state.online })}>
            {t(state.online ? 'fieldLab.fault' : 'fieldLab.recover')}
          </button>
        </div>
      </details>
    </div>
  );
}
