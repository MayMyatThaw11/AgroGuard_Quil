import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flightPath, makeLab, advance, readingState } from '../../src/features/farm-simulation/lib/farmview/fieldLab.ts';
import { inside, type XZ } from '../../src/features/farm-simulation/lib/fieldsim/localFrame.ts';
import { readView } from '../../src/features/farm-simulation/lib/viewMemory.ts';

const ring: XZ[] = [[0,0],[60,0],[60,35],[40,35],[40,10],[20,10],[20,35],[0,35]];
const route = flightPath(ring);
const start = () => ({...makeLab(route), running: true, spray: true});

test('coverage strokes stay inside a concave field and never dispense on transfers', () => {
  assert.ok(route.some(s => !s.work));
  const lab = start();
  for (let i=0; i<6000 && lab.running; i++) {
    advance(lab, .05);
    if (lab.flow > 0) assert.ok(lab.working && inside([lab.x, lab.z], ring));
  }
  assert.equal(lab.done,true);
  assert.ok(lab.used > 0);
  assert.ok(Math.abs(lab.used+lab.tank-10)<1e-8);
  assert.deepEqual(flightPath([]), []);
});
test('fixed steps have the same result across frame rates and a paused clock does not advance', () => {
  const a=start(),b=start();
  for(let i=0;i<300;i++) advance(a,1/60);
  for(let i=0;i<50;i++) advance(b,.1);
  assert.equal(a.used,b.used);
  assert.equal(a.distance,b.distance);
  a.running=false;
  const d=a.distance; advance(a,.25); assert.equal(a.distance,d); assert.equal(a.flow,0);
});
test('flow tracks the setpoint, bounds output, resets on sensor loss and stops on empty', () => {
  const a=start();
  for(let i=0;i<45;i++) advance(a,.1);
  assert.ok(Math.abs(a.flow-a.goal)<.15);
  assert.ok(a.drive>=0 && a.drive<=1);
  a.online=false; advance(a,.1); assert.equal(a.flow,0); assert.equal(a.integral,0);
  a.online=true; a.tank=.0001; advance(a,.1); assert.equal(a.tank,0); assert.equal(a.flow,0);
});
test('rejects invalid, future, mismatched and stale observations and keeps zero', () => {
  const now=Date.parse('2026-01-02T00:00:00Z');
  const sample={device_id:'d',metric:'water_depth_cm',value:0,observed_at:'2026-01-01T23:58:00Z',source:'lorawan:ttn'};
  assert.equal(readingState(sample,'d','water_depth_cm',now),'recent');
  assert.equal(readingState(sample,'other','water_depth_cm',now),'invalid');
  assert.equal(readingState(sample,'d','wind_ms',now),'invalid');
  assert.equal(readingState(sample,'d','water_depth_cm',now+86400000*4),'stale');
  assert.equal(readingState({...sample,value:NaN},'d','water_depth_cm',now),'invalid');
  assert.equal(readingState(sample,'d','water_depth_cm',now-600000),'invalid');
});
test('both new and legacy 3D sessions open ASEAN map', () => {
  assert.equal(readView(null).view,'farm-map');
  assert.equal(readView({getItem:()=>JSON.stringify({view:'spatial',destination:'spatial'}),setItem:()=>{}}).view,'farm-map');
});
