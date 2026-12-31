import assert from 'node:assert/strict';
import { test } from 'node:test';
import { yangonSky } from '../../src/features/farm-simulation/lib/farmmap/yangonSky.ts';

const at = (yangonTime: string) => yangonSky(new Date(`${yangonTime}:00+06:30`));

test('the sky follows the Yangon clock through one day', () => {
  assert.equal(at('2026-12-30T02:00').phase, 'night');
  assert.equal(at('2026-12-30T06:45').phase, 'sunrise');
  assert.equal(at('2026-12-30T12:00').phase, 'day');
  assert.equal(at('2026-12-30T17:30').phase, 'sunset');
  assert.equal(at('2026-12-30T23:00').phase, 'night');
});

test('the sun rises on the left, is highest near noon and sets on the right', () => {
  for (const day of ['2026-12-30', '2026-06-21']) {
    const [morning, noon, evening] = ['06:45', '12:05', '17:35'].map((time) => at(`${day}T${time}`));
    assert.ok(morning.x < noon.x && noon.x < evening.x, day);
    assert.ok(noon.y < morning.y && noon.y < evening.y, day);
  }
});

test('the sun is under the hills once it has set', () => {
  assert.ok(at('2026-12-30T18:05').y > at('2026-12-30T17:41').y);
  assert.ok(at('2026-12-30T23:00').y >= 100);
});
