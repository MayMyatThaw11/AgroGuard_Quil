import assert from 'node:assert/strict';
import test from 'node:test';
import type { FarmRisk } from '../../src/features/farm-simulation/lib/api.ts';
import { dayText, floodNotice, riverDays, stillUseful } from '../../src/features/farm-simulation/lib/floodNotice.ts';

const NOW = new Date('2026-07-29T09:00:00');
type Action = 'none' | 'protect' | 'harvest_early';
const risk = (level: FarmRisk['level'], actions: Action[] = ['protect'], over: Partial<FarmRisk> = {}): FarmRisk => ({
  farm_id: 'farm_a', level, flood_date: level === 'low' ? null : '2026-08-03', missing: [],
  parcels: actions.map((action, i) => ({ id: `F-0${i + 1}`, advice: { action, text: '' }, planting: null })), ...over,
});

test('a failed or missing outlook is never shown as safe', () => {
  for (const value of ['error', risk('unknown', [])] as const) {
    const en = floodNotice(value, false, NOW);
    assert.equal(en.tone, 'unknown');
    assert.match(en.body, /does not mean there is no danger/);
    assert.match(floodNotice(value, true, NOW).body, /မဆိုလိုပါ/);
  }
});

test('a warning gives the date, the time left and what to do', () => {
  const en = floodNotice(risk('high'), false, NOW);
  assert.equal(en.tone, 'high');
  assert.match(en.title, /3 Aug/);
  assert.equal(en.left, '5 days to get ready');
  assert.deepEqual(en.steps.map((s) => s.id), ['drains', 'seed']);
  assert.match(en.body, /Official flood warnings come first/);
  assert.match(floodNotice(risk('watch'), true, NOW).title, /ဩဂုတ်/);
});

test('the time left reads correctly on the last day and after it', () => {
  const left = (iso: string) => floodNotice(risk('high', ['protect'], { flood_date: iso }), false, NOW).left;
  assert.equal(left('2026-07-30'), '1 day to get ready');
  assert.equal(left('2026-07-29'), 'It could start today');
  assert.equal(left('2026-07-28'), 'It could start today');
});

test('only the fields that can be cut in time are told to harvest', () => {
  const both = floodNotice(risk('high', ['harvest_early', 'protect']), false, NOW).steps;
  assert.equal(both[0].text, 'Harvest F-01 before 3 Aug');
  assert.deepEqual(both.map((s) => s.id), ['harvest', 'drains', 'seed']);
  assert.deepEqual(floodNotice(risk('high', ['harvest_early']), false, NOW).steps.map((s) => s.id), ['harvest']);
});

test('days that have passed are not drawn', () => {
  const day = (date: string) => ({ date, likely: 40, could: 60 });
  const river = { watch_pct: 75, days: [day('2026-07-28'), day('2026-07-29'), day('2026-07-30')] };
  assert.deepEqual(riverDays(risk('low', [], { river }), NOW).map((d) => d.date), ['2026-07-29', '2026-07-30']);
  assert.deepEqual(riverDays(risk('low'), NOW), []);
});

test('each day says what could happen, never that it is safe', () => {
  const say = (likely: number, could: number) => dayText({ date: '2026-08-03', likely, could }, 75, false);
  assert.equal(say(30, 60), 'Unlikely to reach watch mark');
  assert.equal(say(60, 80), 'Could pass the watch mark');
  assert.equal(say(60, 101), 'Could pass the flood mark');
  assert.equal(say(101, 130), 'Likely to pass the flood mark');
});

test('a quiet outlook names its limit, and an older forecast is marked', () => {
  const quiet = floodNotice(risk('low', ['none']), false, NOW);
  assert.equal(quiet.tone, 'low');
  assert.match(quiet.body, /Heavy rain near you can still flood/);
  assert.equal(quiet.older, false);
  assert.equal(floodNotice(risk('low', ['none'], { missing: [{ field: 'river_discharge', reason: 'x; showing data from y' }] }), false, NOW).older, true);
});

test('a saved warning is kept until its date, a saved quiet outlook only three days', () => {
  const at = (iso: string) => new Date(iso).getTime();
  assert.equal(stillUseful(risk('high'), at('2026-07-20T09:00:00'), NOW), true);
  assert.equal(stillUseful(risk('high', ['protect'], { flood_date: '2026-07-28' }), at('2026-07-20T09:00:00'), NOW), false);
  assert.equal(stillUseful(risk('low'), at('2026-07-27T09:00:00'), NOW), true);
  assert.equal(stillUseful(risk('low'), at('2026-07-25T09:00:00'), NOW), false);
  assert.equal(stillUseful(risk('unknown'), at('2026-07-29T08:00:00'), NOW), false);
});
