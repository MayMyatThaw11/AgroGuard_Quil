import React, { type CSSProperties } from 'react';
import { Palm, Pagoda, Rower, StiltHouse } from '../yangon/DeltaScene.tsx';

const START = 52;
const LANDING = 244;
// Twelve 40px scallops, one more than the view, so the drift loops without a gap.
const WAVE = `M-40 134${'q10 -7 20 0t20 0'.repeat(12)}`;

/** The boat's place on the river is the loading progress: it lands when the map is ready. */
export const BootScene: React.FC<{ progress: number; still: boolean }> = ({ progress, still }) => (
  <svg className={`aq-boot-scene ${still ? 'is-still' : ''}`} viewBox="0 0 360 168" aria-hidden="true">
    <circle className="aq-boot-sun" cx="246" cy="34" r="17" fill="var(--yangon-sun)" />
    <path className="aq-boot-cloud" d="M48 42a9 9 0 0 1 1 -18a14 14 0 0 1 26 -3a11 11 0 0 1 20 5a8 8 0 0 1 4 16z" fill="var(--yangon-white)" />
    <path className="aq-boot-cloud is-far" d="M190 30a6 6 0 0 1 1 -12a10 10 0 0 1 18 -2a8 8 0 0 1 14 4a6 6 0 0 1 3 10z" fill="var(--yangon-white)" />
    <path className="aq-birds" d="M134 44q5 -6 10 0q5 -6 10 0M166 56q4 -5 8 0q4 -5 8 0" stroke="var(--yangon-white)" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    <path d="M0 96q50 -26 104 -8t116 -6q72 -22 140 4v34H0z" fill="var(--yangon-hills)" />
    <Palm x={30} y={112} size={0.95} />
    <StiltHouse x={84} y={110} size={0.9} />
    <Palm x={124} y={112} size={0.7} />
    <Pagoda x={304} y={108} size={0.85} />
    <Palm x={344} y={112} size={1.05} />
    <path d="M0 108q90 -8 180 2t180 -4v20H0z" fill="var(--yangon-field-far)" />
    <path d="M0 116h360v52H0z" fill="var(--yangon-water-light)" />
    <path className="aq-boot-wave" d={WAVE} stroke="var(--yangon-white)" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    <g className="aq-boot-travel" style={{ '--boat-x': `${START + (LANDING - START) * progress}px` } as CSSProperties}>
      <Rower x={0} y={140} size={1.05} />
    </g>
    <path d="M0 158q60 -12 130 -3t140 -1q46 -6 90 -4v18H0z" fill="var(--yangon-field-near)" />
    <path d="M22 158l-3 -9M27 158v-11M32 158l3 -9M318 154l-3 -9M323 154v-11M328 154l3 -9" stroke="var(--yangon-palm-leaf-dark)" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);
