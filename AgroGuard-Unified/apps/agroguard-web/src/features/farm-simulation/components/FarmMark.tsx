import React, { useId } from 'react';

const marks = {
  brand:['#98e064','#0fa58d','M15 28C6 24 3 18 4 10q13 1 11 18M17 23Q14 6 29 3q1 15-12 20','M8 15l7 12m3-7 6-10'],
  operations:['#92df7b','#169b96','M3 8l9-4 9 4 8-4v20l-8 4-9-4-9 4z','M12 5v18m9-14v18M4 20l8-7 9 4 7-6'],
  agronomy:['#fad96a','#e48726','M15 27Q3 26 4 14q11 1 11 13M16 18Q6 16 7 6q9 0 9 12M18 23q0-11 11-12-1 11-11 12M17 13Q15 4 24 2q2 8-7 11','M15 29l3-15'],
  explorer:['#7dd1fd','#5273df','M3 6h10l3 4h11q2 0 2 3v11q0 3-3 3H6q-3 0-3-3z','M4 15h24m-18 6h9'],
  workflows:['#d4acff','#8764e8','M11 3h10v9H11zM2 20h10v9H2zM20 20h10v9H20z','M16 11v5M7 20v-4h18v4'],
  agents:['#68d9ee','#3098bf','M4 11l12-7 12 7v13l-12 6-12-6z','M4 11l12 7 12-7m-12 7v11M10 8l12 7'],
  tests:['#ffa195','#d3528b','M11 4h10v9l8 12q1 3-3 3H6q-4 0-3-3l8-12z','M9 4h14M8 19q4-3 8 0t8 0'],
  knowledge:['#fbc47b','#d76c42','M3 6q8-2 13 3 5-5 13-3v20q-8-2-13 2-5-4-13-2z','M16 9v18M7 12l5 1m8 0 5-1'],
  drone:['#ffc76d','#e97038','M10 12l6-3 6 3v8l-6 3-6-3zM2 5h8v5H2zM22 5h8v5h-8zM2 22h8v5H2zM22 22h8v5h-8z','M7 9l5 5m8 0 5-5M7 23l5-5m8 0 5 5'],
  sensor:['#65ddcc','#0b9984','M10 14h12v12H10zM14 25h4v6h-4z','M5 9Q16-2 27 9M9 12q7-7 14 0M14 19h4'],
  water:['#66e7ed','#2674d8','M16 2Q27 15 27 19a11 11 0 1 1-22 0Q5 14 16 2','M10 19q0 5 5 5'],
  forecast:['#94c6ff','#6965db','M3 18h6v10H3zM13 13h6v15h-6zM23 8h6v20h-6z','M3 12l8-6 6 1 6-5'],
  market:['#f8cc64','#db8051','M6 14h20v14H6zM3 14l3-10h20l3 10q-3 5-8 1-5 4-10 0-5 4-8-1','M12 5l-1 9m9-9 1 9m-9 12v-6h8v6'],
  settings:['#a3becd','#657b9c','M10 3h12l7 12-7 13H10L3 15z','M21 15a5 5 0 1 1-10 0 5 5 0 1 1 10 0'],
  fleet:['#ffad75','#cd5850','M5 5h13l2 9h8v9H4z','M9 11h6M12 23a4 4 0 1 1-8 0 4 4 0 1 1 8 0m16 1a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
  weather:['#ffde74','#f59145','M22 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0M7 27a5 5 0 0 1 1-10q6-12 15 0a5 5 0 0 1 2 10z','M7 21h17'],
} as const;

export function FarmMark({ name, size=23 }: { name: keyof typeof marks; size?: number }) {
  const id=useId().replace(/:/g,'');
  const [start,end,body,detail]=marks[name];
  return <svg className="farm-mark" aria-hidden="true" width={size} height={size} viewBox="0 0 32 32" style={{flexShrink:0}}>
    <defs><linearGradient id={id} x1="0" y1="0" x2=".75" y2="1"><stop stopColor={start}/><stop offset="1" stopColor={end}/></linearGradient></defs>
    <path d={body} fill={`url(#${id})`} />
    <path d={detail} stroke="var(--surface-sunken,#183128)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
  </svg>;
}
