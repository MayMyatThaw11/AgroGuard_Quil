import assert from 'node:assert/strict';
import test from 'node:test';
import { effectsFor, type WeatherNow } from '../../src/features/farm-simulation/lib/farmview/weatherFx.ts';
import { riverMotion } from '../../src/features/farm-simulation/lib/riverMotion.ts';

const weather = (over: Partial<WeatherNow>): WeatherNow => ({
  weather_code: 0, precipitation: 0, rain: 0, cloud_cover: 10, wind_speed_10m: 1, wind_direction_10m: 270, wind_gusts_10m: 2,
  is_day: 1, visibility: 20000, temperature_2m: 30, relative_humidity_2m: 60, ...over,
});
const fx = (over: Partial<WeatherNow>) => effectsFor(weather(over), false);

test('stronger wind makes the water quicker and higher, and bends the palms more', () => {
  const calm = riverMotion(fx({ wind_speed_10m: 1 }), true);
  const windy = riverMotion(fx({ wind_speed_10m: 11 }), true);
  assert.ok(windy.waveSeconds < calm.waveSeconds);
  assert.ok(windy.waveHeight > calm.waveHeight);
  assert.ok(windy.sway > calm.sway);
  assert.equal(calm.gusts, false);
  assert.equal(windy.gusts, true);
});

test('the water runs the way the wind blows', () => {
  assert.equal(riverMotion(fx({ wind_direction_10m: 270 }), true).direction, 1);
  assert.equal(riverMotion(fx({ wind_direction_10m: 90 }), true).direction, -1);
});

test('live rain, cloud and wind belong to today and are never drawn on another day', () => {
  const storm = fx({ weather_code: 95, rain: 12, cloud_cover: 100, wind_speed_10m: 12 });
  assert.deepEqual([riverMotion(storm, true).rain, riverMotion(storm, true).clouds > 0], ['storm', true]);
  assert.deepEqual(riverMotion(storm, false), riverMotion(null, true));
  assert.deepEqual([riverMotion(storm, false).rain, riverMotion(storm, false).clouds], ['none', 0]);
});
