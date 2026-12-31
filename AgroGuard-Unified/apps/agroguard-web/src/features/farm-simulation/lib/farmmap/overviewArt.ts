import type { Country } from './farmMapTypes.ts';

// Original drawings. The field patches, pond waves and shared tree canopies follow how Burmese parabaik maps draw farmland.
type Point = [number, number];
export const INK = '#23403c';
const P = {rice:'#8dbb57',ripe:'#e8b63f',water:'#8fcbc9',earth:'#c98d56',leaf:'#3f8a4f',leafLight:'#6fae5c',trunk:'#7a4f30',cloth:'#c2452f',pale:'#fbf6e6',grey:'#6d7470'};
const pl = (pts: Point[], fill: string, w = 1.6) => `<path d="M${pts.map(p=>p.join(' ')).join('L')}Z" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/>`;
const ln = (d: string, c = INK, w = 1.5) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fl = (d: string, fill: string, w = 1.5) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
type Crop = 'rice' | 'ripe' | 'water' | 'earth';
const PLOTS: [Point[], Crop][] = [
 [[[41,55],[59,52],[77,54],[79,68],[60,70],[39,69]],'rice'],
 [[[79,54],[92,55],[103,60],[104,71],[81,68]],'ripe'],
 [[[17,61],[28,56],[39,55],[37,69],[14,72]],'water'],
 [[[39,71],[60,72],[80,70],[78,85],[60,88],[43,86]],'ripe'],
 [[[82,70],[104,73],[97,83],[80,85]],'rice'],
 [[[14,74],[37,71],[41,86],[25,83]],'earth'],
];
function marks([ring, k]: [Point[], Crop]): string {
  const cx = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
  const cy = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
 if(k==='water')return ln(`M${cx-8} ${cy-2}q3-3 6 0t6 0M${cx-5} ${cy+3}q3-3 6 0t6 0`,'#fff',1.3);
 if(k==='earth')return ln(`M${cx-8} ${cy-3}l15 -1M${cx-7} ${cy+1}l15 -1M${cx-5} ${cy+5}l12 -1`,'#8a5a34',1.2);
 const col=k==='rice'?'#4d7f35':'#a8741c';return [-9,-3,3,9].map((dx,j)=>ln(`M${cx+dx} ${cy+3+(j%2)}v-5m-2 1l2 2l2 -2`,col,1.2)).join('');
}
const plots = (n: number) => PLOTS.slice(0, n).reverse().map((plot) => pl(plot[0], P[plot[1]]) + marks(plot)).join('');
const palm = (x: number, y: number, h = 30) => ln(`M${x} ${y}q3 -${h/2} 1 -${h}`,INK,4)+ln(`M${x} ${y}q3 -${h/2} 1 -${h}`,P.trunk,2)+[[-13,3],[-10,-6],[0,-11],[10,-7],[13,2]].map(([a,b])=>fl(`M${x+1} ${y-h}q${a/2} ${b-6} ${a} ${b}q${-a/2} ${-1} ${-a} ${-b}Z`,P.leaf,1.2)).join('');
const grove = (x: number, y: number) => [0,10,20].map(d=>ln(`M${x+d} ${y}v-9m0 0l-4 -6m4 6l4 -6`,INK,2)).join('')+fl(`M${x-9} ${y-13}q-3 -8 6 -9q1 -8 10 -6q6 -7 12 0q9 -1 8 7q6 5 -1 9q-18 4 -35 -1Z`,P.leaf)+ln(`M${x-2} ${y-17}q3 -3 6 0M${x+9} ${y-21}q3 -3 6 0M${x+17} ${y-16}q3 -3 6 0`,P.leafLight,1.6);
const house = (x: number, y: number, roof: string = P.cloth) => ln(`M${x+4} ${y}v-9M${x+15} ${y}v-9M${x+26} ${y}v-9`,INK,2)+pl([[x+2,y-9],[x+28,y-9],[x+27,y-20],[x+3,y-20]],'#e9d3a1')+pl([[x-3,y-19],[x+5,y-31],[x+25,y-31],[x+33,y-19]],roof)+pl([[x+12,y-9],[x+18,y-9],[x+18,y-17],[x+12,y-17]],P.trunk,1);
const SCENES: Record<Country, () => string> = {
 Myanmar:()=>palm(28,56,30)+house(38,56)+fl('M74 55q2 -14 12 -14t13 14Z',P.water)+ln('M78 52q3 -3 5 0t5 0t5 0M81 47q3 -3 5 0t5 0','#fff',1.2)+ln('M73 56q13 -4 27 0',P.trunk,3),
 Thailand:()=>fl('M36 45q0 -11 14 -11h18q9 0 12 8l1 6q-4 3 -8 1v9h-5v-8h-17v8h-5v-9q-8 0 -10 -4Z','#5d6668')+fl('M78 37q-2 -10 -13 -9q7 2 8 9M80 37q9 -8 15 2q-8 -4 -11 1','#d9d2bd',1.2)+fl('M74 37q8 -3 13 4l2 7q-6 4 -10 -1Z','#5d6668')+'<circle cx="83" cy="42" r="1.3" fill="#fff"/>'+ln('M30 58q4 -3 8 0t8 0t8 0t8 0t8 0t8 0','#fff',1.6),
 Laos:()=>fl('M44 55l-5 -18h34l-5 18q-12 4 -24 0Z','#d9a657')+ln('M42 44h28M43 50h26M50 38l3 18M58 38v19M66 38l-4 18','#8a5a34',1.2)+fl('M38 37q2 -13 18 -14t18 14q-18 5 -36 0Z',P.pale)+ln('M48 30q2 -2 4 0M57 28q2 -2 4 0M63 33q2 -2 4 0',P.grey,1.2)+ln('M50 18q-3 -4 0 -8M58 16q-3 -4 0 -8',P.grey,1.5)+grove(84,56),
 Cambodia:()=>[32,54,76].map((x,i)=>ln(`M${x} 57v-${36+i%2*3}`,P.trunk,3)+[0,9,18,27].map((d,j)=>fl(`M${x} ${53-d}q${j%2?9:-9} -9 ${j%2?11:-11} 0q${j%2?-4:4} 5 ${j%2?-11:11} 0Z`,P.leaf,1.2)+`<circle cx="${x+(j%2?-4:4)}" cy="${51-d}" r="1.9" fill="${P.cloth}" stroke="${INK}" stroke-width=".8"/>`).join('')).join(''),
 Vietnam:()=>palm(30,55,28)+palm(95,55,24)+fl('M38 50q22 9 46 0q-3 10 -13 10h-20q-9 0 -13 -10Z',P.trunk)+fl('M50 51q0 -9 7 -9t7 9','#e9d3a1')+['#e8b63f',P.cloth,'#8dbb57'].map((c,i)=>`<circle cx="${68+i*4}" cy="${49-i%2*3}" r="3" fill="${c}" stroke="${INK}"/>`).join('')+ln('M34 62q4 -3 8 0t8 0t8 0t8 0t8 0t8 0','#fff',1.6),
 Malaysia:()=>pl([[50,57],[56,28],[63,28],[70,57]],P.water)+ln('M57 50q3 -3 6 0M57 43q3 -3 5 0M58 36q2 -2 4 0','#fff',1.4)+palm(36,56,34)+palm(84,56,30)+ln('M47 57l7 -29M73 57l-8 -29',P.trunk,2),
 Singapore:()=>pl([[34,56],[34,34],[60,24],[86,34],[86,56]],'#dff0ea')+ln('M60 24v32M47 29v27M73 29v27M34 41h52',INK,1.2)+[42,54,67,79].map(x=>fl(`M${x} 56q-7 -3 -5 -10q3 0 5 4q2 -5 5 -4q2 7 -5 10Z`,P.leafLight,1.1)).join(''),
 Indonesia:()=>fl('M22 57q3 -10 18 -11q3 -9 17 -10q4 -10 17 -8q11 1 12 10q13 2 14 19Z',P.rice)+fl('M22 57q20 -7 78 0Z',P.water,1.2)+ln('M40 46q20 -6 53 1M57 36q14 -4 29 2',INK,1.5)+ln('M42 50q22 -5 50 1M59 40q12 -3 27 2','#dff0c0',1.5)+palm(30,48,22),
 Philippines:()=>fl('M20 57l14 -22l9 7l15 -26l16 21l8 -7l18 27Z',P.leaf)+ln('M27 51q30 5 66 0M33 43q26 5 52 0M46 34q14 4 26 0','#e8d98a',2.2)+ln('M27 54q30 5 66 0M33 46q26 5 52 0M46 37q14 4 26 0',INK,1),
 Brunei:()=>pl([[42,50],[42,34],[62,34],[66,42],[84,42],[86,50]],P.cloth)+pl([[46,34],[48,23],[61,23],[62,34]],'#dff0ea')+`<circle cx="52" cy="51" r="8" fill="${INK}"/><circle cx="52" cy="51" r="3.4" fill="${P.ripe}"/><circle cx="79" cy="53" r="5.5" fill="${INK}"/><circle cx="79" cy="53" r="2.2" fill="${P.ripe}"/>`+fl('M86 44l12 -3v14l-12 -3Z',P.ripe),
 'Timor-Leste':()=>ln('M60 57q-2 -14 0 -34M60 48q-12 -3 -17 -12M60 44q12 -3 17 -13M60 34q-8 -2 -11 -9M60 32q8 -2 11 -8',P.trunk,2.4)+[[43,36,-1],[77,31,1],[49,25,-1],[71,24,1],[60,22,1],[50,42,-1],[71,38,1]].map(([x,y,s])=>fl(`M${x} ${y}q${s*3} -9 ${s*12} -7q0 8 ${-s*12} 7Z`,P.leaf,1.2)).join('')+[[53,44],[57,40],[66,42],[62,37],[54,31],[66,30]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="2.7" fill="${P.cloth}" stroke="${INK}" stroke-width="1"/>`).join(''),
};

export const patches = (farms: number) => (farms <= 1 ? 1 : farms <= 5 ? 2 : farms <= 20 ? 3 : farms <= 50 ? 4 : 6);

// Small farms fill only the top row of fields, so the picture sits lower to stay close to its name.
export const sceneDrop = (farms: number) => (patches(farms) <= 3 ? 14 : 0);

export const SCENE_SIZE = { width: 104, height: 88 };

const svg = (width: number, height: number, box: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${box}">${body}</svg>`;

export const sceneSvg = (country: Country, farms: number) => svg(SCENE_SIZE.width, SCENE_SIZE.height, '8 4 104 88', `<g class="plots">${plots(patches(farms))}</g>${SCENES[country]()}`);

const SEA = { light: '#a4d8d3', deep: '#66afb0' };
const swell = (y: number, color: string) => ln(`M-40 ${y}q10 -13 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0`, color, 1.3);
const steps = (y: number) => [0, 20, 40, 60].map((x) => ln(`M${x + 4} ${y}h3v-3h3v-3h3v3h3v3h3`, SEA.light, 1)).join('');

// Acheik cloth bands: nested parallel waves with a stepped stripe between them.
export const ACHEIK = { width: 80, height: 64, svg: svg(80, 64, '0 0 80 64', swell(14, SEA.light) + swell(18.5, SEA.deep) + swell(23, SEA.light) + steps(50)) };
