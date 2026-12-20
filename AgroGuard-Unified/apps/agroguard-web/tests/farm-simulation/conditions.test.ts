import test from 'node:test';
import assert from 'node:assert/strict';
import {
  irrigationVolume,
  pointReading,
  waterPreview,
  type PointWeather,
} from '../../src/features/farm-simulation/lib/conditions.ts';

test('area weather requires same place and fresh offset-correct observation', () => {
  const report: PointWeather = {
    provider: 'test',
    current: { temperature_2m: 30, precipitation: 0 },
    stale: false,
    time: '2026-12-01T06:30',
    utc_offset_seconds: 23400,
    units: { temperature_2m: '°C', precipitation: 'mm' },
    interval_s: 900,
    missing: [],
    source: {
      url: 'https://example.org/?latitude=16&longitude=96',
      provider: 'test',
      sha256: '',
      retrieved_at: '',
    },
  };
  const now = Date.parse('2026-12-01T00:00:00Z');
  assert.equal(pointReading(report, 16.003, 96, now)?.rain, 0);
  assert.equal(pointReading(report, 17, 96, now), null);
  assert.equal(pointReading(report, 16, 96, now - 1), null);
  assert.equal(pointReading(report, 16, 96, now + 3600000), null);
  assert.equal(pointReading({ ...report, stale: true }, 16, 96, now), null);
  assert.equal(pointReading({ ...report, units: {} }, 16, 96, now), null);
});

test('manual depths require explicit values and never produce negative volume', () => {
  assert.equal(irrigationVolume('2', '10', '4'), 120);
  assert.equal(irrigationVolume('2', '10', '11'), 0);
  assert.equal(irrigationVolume('2', '10', ''), null);
  assert.equal(irrigationVolume('-2', '10', '0'), null);
  assert.equal(waterPreview('10', '-11'), 0);
  assert.equal(waterPreview('10', '3'), 13);
  assert.equal(waterPreview('', '3'), null);
});
