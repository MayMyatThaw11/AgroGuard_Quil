import assert from 'node:assert/strict';
import test from 'node:test';
import type { FarmRisk } from '../../src/features/farm-simulation/lib/api.ts';
import { floodNotice } from '../../src/features/farm-simulation/lib/floodNotice.ts';

type Action = 'none' | 'protect' | 'harvest_early';
const risk = (level: FarmRisk['level'], actions: Action[] = ['protect'], over: Partial<FarmRisk> = {}): FarmRisk => ({
  farm_id: 'farm_a', level, flood_date: level === 'low' ? null : '2026-08-03', missing: [],
  parcels: actions.map((action, i) => ({ id: `F-0${i + 1}`, advice: { action, text: '' }, planting: null })), ...over,
});

test('a failed or missing outlook is never shown as safe', () => {
  for (const value of ['error', risk('unknown', [])] as const) {
    const en = floodNotice(value, false);
    assert.equal(en.tone, 'unknown');
    assert.match(en.body, /does not mean there is no danger/);
    assert.match(floodNotice(value, true).body, /မဆိုလိုပါ/);
  }
});

test('a warning gives the date and what to do', () => {
  const en = floodNotice(risk('high'), false);
  assert.equal(en.tone, 'high');
  assert.match(en.title, /3 Aug/);
  assert.match(en.body, /Clear the drains and check the bunds/);
  assert.match(floodNotice(risk('watch'), true).title, /ဩဂုတ်|သြဂုတ်/);
});

test('only the fields that can be cut in time are told to harvest', () => {
  const { body } = floodNotice(risk('high', ['harvest_early', 'protect']), false);
  assert.match(body, /Field F-01: plan to harvest before 3 Aug/);
  assert.match(body, /Clear the drains/);
  assert.doesNotMatch(floodNotice(risk('high', ['harvest_early']), false).body, /Clear the drains/);
});

test('a quiet outlook names its limit, and an older forecast is marked', () => {
  const quiet = floodNotice(risk('low', ['none']), false);
  assert.equal(quiet.tone, 'low');
  assert.match(quiet.body, /Heavy rain near you can still flood/);
  assert.equal(quiet.older, false);
  assert.equal(floodNotice(risk('low', ['none'], { missing: [{ field: 'river_discharge', reason: 'x; showing data from y' }] }), false).older, true);
});
