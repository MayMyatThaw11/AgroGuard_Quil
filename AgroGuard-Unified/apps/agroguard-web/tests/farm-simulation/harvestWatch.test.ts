import test from 'node:test';
import assert from 'node:assert/strict';
import regions from '../../src/features/farm-simulation/lib/farmmap/mm-admin1.json' with { type: 'json' };
import { completeLots, regionAt, lotSummary, rainWindow } from '../../src/features/farm-simulation/lib/farmmap/harvestWatch.ts';
import type { Lot, LotList } from '../../src/features/farm-simulation/lib/api.ts';

const now = Date.parse('2026-03-01T17:30:00Z');
const row = (id: string, changes: Partial<Lot> = {}) =>
  ({ id, farm_id:'m', harvested_on:'2026-03-02', flags:[], ...changes } as Lot);
const page = (lots: Lot[]) => ({ farm_id:'m', total:lots.length, offset:0, lots } as LotList);

test('Myanmar anchors, outside and holes', () => {
  assert.equal(regions.length,14);
  for (const r of regions) assert.equal(regionAt(regions,r.lat,r.lon),r.name);
  assert.equal(regionAt(regions,0,0),undefined);
  const polys = [[[[0,0],[0,4],[4,4],[4,0]], [[1,1],[1,3],[3,3],[3,1]]]];
  assert.equal(regionAt([{...regions[0],polys}],2,2),undefined);
});

test('pagination rejects gaps, changed totals, duplicate IDs and mixed farms', async () => {
  const read = (changes: Partial<LotList>) => completeLots('m', async offset =>
    ({...page([row(String(offset))]), offset, total:2, ...(offset ? changes : {})}));
  assert.equal((await read({})).lots.length,2);
  for (const change of [{total:3},{offset:2},{lots:[]},{lots:[row('0')]},{farm_id:'x'}])
    await assert.rejects(read(change));
});

test('Myanmar midnight, 30 days, voids and evidence categories', () => {
  const lots = [row('a',{flags:['wet']}), row('b',{harvested_on:'2026-02-01',moisture_now:0}), row('c'),
    row('d',{harvested_on:'2026-01-31'}), row('e',{harvested_on:'2026-03-03'}), row('f',{voided_at:'2026-03-02'})];
  assert.deepEqual(lotSummary(page(lots),'m',now), {flags:1,checked:1,unknown:1,issues:['a · wet']});
});

test('invalid dates, repeated IDs, incomplete or mixed lists fail closed', () => {
  for (const list of [page([row('a'),row('a')]), page([row('a',{harvested_on:'2026-02-30'})]),
    page([row('a',{farm_id:'x'})]), {...page([]),total:1}, {...page([]),offset:1}]) {
    assert.equal(lotSummary(list,'m',now),null);
  }
});

test('24 complete point forecast hours including genuine zero', () => {
  const area=regions[0];
  const time=Array.from({length:24},(_,i)=>(Math.floor(now/3600000)+i+1)*3600);
  const precipitation=time.map(()=>1);
  const grid={latitude:area.lat,longitude:area.lon,hourly_units:{time:'unixtime',precipitation:'mm'},hourly:{time,precipitation}};
  const rain=(changes:object)=>rainWindow({...grid,...changes},area,now);
  assert.equal(rain({}),24);
  assert.equal(rain({hourly:{time,precipitation:time.map(()=>0)}}),0);
  for (const changes of [{latitude:0},{hourly_units:{time:'unixtime',precipitation:'in'}},
    {hourly:{time:time.slice(1),precipitation:precipitation.slice(1)}},
    {hourly:{time:time.map((t,i) => i === 2 ? time[1] : t),precipitation}},
    ...[-1,NaN,null].map(value => ({hourly:{time,precipitation:[value,...precipitation.slice(1)]}}))])
    assert.equal(rain(changes),null);
});
