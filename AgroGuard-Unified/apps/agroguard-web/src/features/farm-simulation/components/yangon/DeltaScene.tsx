import type { CSSProperties } from 'react';
import { cloudCount, type Fx } from '../../lib/farmview/weatherFx.ts';
import { useYangonSky, type YangonNow } from './useYangon.ts';
import './deltaScene.css';

const at = (x: number, y: number, size: number) => `translate(${x} ${y}) scale(${size})`;

type Place = { x: number; y: number; size: number };

export function Palm({ x, y, size }: Place) {
  return (
    <g transform={at(x, y, size)}>
      <g className="aq-palm">
        <path d="M0 0q3 -21 0 -42" stroke="var(--yangon-palm-trunk)" strokeWidth="3" fill="none" />
        <path d="M0 -42q-10 -14 -24 -2q14.4 -1.6 24 2" fill="var(--yangon-palm-leaf)" />
        <path d="M0 -42q10 -14 24 -2q-14.4 -1.6 -24 2" fill="var(--yangon-palm-leaf-light)" />
        <path d="M0 -42q-8 -4 -19 11q11.4 -4.2 19 -11" fill="var(--yangon-palm-leaf-dark)" />
        <path d="M0 -42q8 -4 19 11q-11.4 -4.2 -19 -11" fill="var(--yangon-palm-leaf)" />
        <path d="M0 -42q-3 -20 -10 -21q6 2.2 10 21" fill="var(--yangon-palm-leaf-light)" />
        <path d="M0 -42q4 -20 11 -20q-6.6 2 -11 20" fill="var(--yangon-palm-leaf)" />
      </g>
    </g>
  );
}

export function Pagoda({ x, y, size }: Place) {
  return (
    <g transform={at(x, y, size)}>
      <path d="M-32 0h64l-6 -7h-52zM-24 -7h48l-5 -6h-38z" fill="var(--yangon-pagoda-base)" />
      <path d="M-17 -13c1 -17 9 -18 11 -30l6 -31 6 31c2 12 10 13 11 30z" fill="var(--yangon-pagoda-gold)" />
      <path d="M0 -74l6 31c2 12 10 13 11 30h-11c0 -20 -4 -28 -6 -61z" fill="var(--yangon-pagoda-shade)" />
      <path d="M-9 -38h18M-12 -30h24M-15 -21h30" stroke="var(--yangon-pagoda-line)" strokeWidth="1.6" />
      <circle cy="-76" r="2.6" fill="var(--yangon-pagoda-gold)" />
    </g>
  );
}

export function StiltHouse({ x, y, size }: Place) {
  return (
    <g transform={at(x, y, size)}>
      <path d="M-22 0v-16M-8 0v-16M8 0v-16M22 0v-16" stroke="var(--yangon-house-post)" strokeWidth="2.6" />
      <path d="M-26 -14h52v-20h-52z" fill="var(--yangon-house-wall)" />
      <path d="M-6 -14h12v-15h-12z" fill="var(--yangon-house-door)" />
      <path d="M-34 -31l14 -21h40l14 21z" fill="var(--yangon-house-roof)" />
      <path d="M-24 -41h48" stroke="var(--yangon-house-thatch)" strokeWidth="2" />
    </g>
  );
}

export function Rower({ x, y, size }: Place) {
  return (
    <g transform={at(x, y, size)}>
      <g className="aq-boat">
        <path d="M-40 -5q40 14 80 0l-9 10h-62z" fill="var(--yangon-boat)" />
        <g className="aq-rower">
          <path d="M20 -1v-19" stroke="var(--yangon-rower-shirt)" strokeWidth="7" strokeLinecap="round" />
          <circle cx="20" cy="-27" r="4.4" fill="var(--yangon-rower-skin)" />
          <path d="M8 -27l12 -9 12 9z" fill="var(--yangon-rower-hat)" />
        </g>
        <path className="aq-oar" d="M24 -17l12 22" stroke="var(--yangon-oar)" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M-18 0q9 -9 18 0" fill="var(--yangon-harvest)" />
      </g>
    </g>
  );
}

const CLOUDS = [
  { top: 8, size: 1, seconds: 110, at: 58 },
  { top: 26, size: 0.7, seconds: 150, at: 12 },
  { top: 2, size: 1.3, seconds: 130, at: 30 },
  { top: 36, size: 0.9, seconds: 95, at: 78 },
  { top: 14, size: 1.15, seconds: 170, at: -8 },
];
const STARS = [[62, 14], [70, 38], [88, 10], [94, 42], [56, 44], [44, 8], [30, 34], [14, 52], [50, 26], [76, 56], [98, 24], [6, 12]];

export function Skyline({ fx }: { fx?: Fx | null }) {
  const now = useYangonSky();
  return <DeltaScene now={fx ? { ...now, fx } : now} />;
}

export function DeltaScene({ now, alert }: { now: Pick<YangonNow, 'sky' | 'fx'>; alert?: boolean }) {
  const { sky, fx } = now;
  const style = {
    '--sun-x': `${sky.x.toFixed(2)}%`,
    '--sun-y': `${sky.y.toFixed(2)}%`,
    '--cloud': fx.cloud,
    '--sway': `${(fx.swayAmp * 7).toFixed(1)}deg`,
  } as CSSProperties;
  return (
    <div className="aq-scene" style={style} data-phase={sky.phase} data-rain={fx.precip} data-fog={fx.fog} aria-hidden="true">
      <i className="aq-sky is-sunrise" />
      <i className="aq-sky is-day" />
      <i className="aq-sky is-sunset" />
      <i className="aq-sky is-night">
        {STARS.map(([left, top]) => <i key={`${left}-${top}`} className="aq-star" style={{ left: `${left}%`, top: `${top}%` }} />)}
        <i className="aq-moon" />
      </i>
      <i className="aq-sun-track"><i className="aq-sun" /></i>
      <i className="aq-overcast" />
      {CLOUDS.slice(0, cloudCount(fx.cloud, true)).map((cloud) => (
        <i key={cloud.at} className="aq-cloud" style={{ top: `${cloud.top}%`, '--at': `${cloud.at}%`, animationDuration: `${cloud.seconds}s`, animationDelay: `${(-cloud.seconds * (cloud.at + 35)) / 140}s` } as CSSProperties}>
          <svg viewBox="0 0 90 34" width={90 * cloud.size}>
            <path d="M14 32a11 11 0 0 1 1 -22a17 17 0 0 1 31 -4a14 14 0 0 1 24 6a10 10 0 0 1 5 20z" />
          </svg>
        </i>
      ))}
      <div className="aq-delta" data-alert={alert}>
        <svg viewBox="1200 0 2400 120">
          <g className="aq-land">
          <path d="M1200 88q240 -10 480 -2t480 4q220 -12 430 -8t430 -6 300 -4 280 -8v60H1200z" fill="var(--yangon-hills)" />
          <Palm x={1420} y={98} size={1} />
          <Palm x={1450} y={98} size={0.7} />
          <Pagoda x={1700} y={94} size={0.7} />
          <Palm x={1980} y={98} size={0.9} />
          <Palm x={2260} y={98} size={1.2} />
          <Palm x={2470} y={98} size={0.8} />
          <Palm x={3090} y={98} size={0.8} />
          <Pagoda x={2840} y={94} size={0.62} />
          <Pagoda x={2930} y={94} size={0.85} />
          <Pagoda x={3500} y={90} size={1} />
          <Palm x={3436} y={96} size={0.9} />
          <Palm x={3566} y={98} size={1.25} />
          <StiltHouse x={2340} y={102} size={1.05} />
          <path d="M1200 98q240 -6 480 2t480 0q240 6 460 -2t560 -4 420 -6v40H1200z" fill="var(--yangon-field-far)" />
          <path d="M1200 104q480 4 960 2q330 -4 640 -2t800 -8v10q-450 10 -800 6t-640 2q-480 4 -960 0z" fill="var(--yangon-river)" />
          <Rower x={3190} y={104} size={1} />
          <path d="M1200 112q480 4 960 1q330 -4 640 -1t800 -8v18H1200z" fill="var(--yangon-field-near)" />
          {sky.phase === 'night' || fx.precip !== 'none' ? null : (
            <path className="aq-birds" d="M2700 30q5 -6 10 0q5 -6 10 0M2736 42q4 -5 8 0q4 -5 8 0M3310 40q5 -6 10 0q5 -6 10 0" stroke="var(--yangon-white)" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          )}
          </g>
          {alert === undefined ? null : (
            <>
              <path d="M3380 112v-52" stroke="var(--yangon-mast)" strokeWidth="3.4" strokeLinecap="round" />
              <path d="M3368 78l20 -7 3 9 -20 7z" fill="var(--yangon-solar-panel)" />
              <circle className="aq-delta-signal" cx="3380" cy="54" r="6" />
              <path className="aq-delta-wave" d="M3369 48a13 13 0 0 1 22 0M3362 42a21 21 0 0 1 36 0" fill="none" strokeWidth="3" strokeLinecap="round" />
            </>
          )}
        </svg>
      </div>
      {fx.fog === 'none' ? null : <><i className="aq-fog" /><i className="aq-fog is-back" /></>}
      {fx.precip === 'none' ? null : <><i className="aq-rain" /><i className="aq-rain is-near" /></>}
      {fx.lightning ? <i className="aq-flash" /> : null}
    </div>
  );
}
