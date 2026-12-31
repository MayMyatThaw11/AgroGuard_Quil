import assert from 'node:assert/strict';
import test from 'node:test';
import type { FarmReport, FloodBoard, IncidentBoard, IncidentCase, IncidentSignal, RecoveryView } from '../../src/features/farm-simulation/lib/api.ts';
import { attention, headline, stillClosed, waitingFarms } from '../../src/features/farm-simulation/components/admin/attention.ts';

const NOW = '2026-12-30T09:00:00+00:00';
const ok = { state: 'ok' as const, reason: null, rows: [] };

function recovery(change: Partial<RecoveryView> = {}): RecoveryView {
  return {
    checked_at: NOW,
    market: ok,
    services: [],
    uploads: {
      ...ok,
      rows: [
        { path: 'records', state: 'working', checked_at: NOW },
        { path: 'photos', state: 'working', checked_at: NOW },
      ],
      outages: [],
      photos_waiting: [],
    },
    feeds: ok,
    gaps: ok,
    rejected: ok,
    jobs: ok,
    releases: { ...ok, state: 'off', current: null, paused: false },
    ...change,
  };
}

const report = {
  totals: { users: 7 },
  countries: [{ regions: [{ farms: [{ farm_id: 'farm_a', users: 3 }] }] }],
  unlocated: { farms: [{ farm_id: 'farm_b', users: 1 }] },
} as unknown as FarmReport;

const signal = (kind = 'sensor_failure', farm = 'farm_a'): IncidentSignal => ({
  id: kind + farm,
  kind,
  source: null,
  since: '2026-12-29T09:00:00+00:00',
  farms: [{ farm_id: farm, devices: [`${farm}-tube`] }],
});

const incident = (change: Partial<IncidentCase> = {}): IncidentCase => ({
  ...signal(),
  status: 'open',
  revision: 1,
  reviewer: 'code:May',
  opened_at: NOW,
  followups: { farm_a: { status: 'open', evidence: null } },
  timeline: [],
  ...change,
});

const board = (signals: IncidentSignal[] = [], cases: IncidentCase[] = []): IncidentBoard => ({
  signals,
  cases,
  reviewers: ['code:May'],
  me: 'code:May',
});

const rows = (view: RecoveryView | null, cases: IncidentBoard | null, people: FarmReport | null = report) =>
  attention({ recovery: view, board: cases, report: people }, false);

test('a working system has nothing to do', () => {
  assert.deepEqual(rows(recovery(), board()), []);
  assert.equal(headline(0, [], false), 'Nothing needs attention');
  assert.equal(headline(1, [], false), '1 thing needs attention');
  assert.equal(headline(3, [], false), '3 things need attention');
});

test('a failed load never reads as nothing wrong', () => {
  const shown = headline(0, ['recovery'], false);
  assert.doesNotMatch(shown, /nothing/i);
  assert.match(shown, /could not be checked/i);
  assert.match(headline(2, ['cases'], false), /at least 2/i);
  assert.doesNotMatch(headline(0, ['recovery'], true), /မရှိပါ/);
});

test('a part of the server that cannot be read is a problem of its own', () => {
  const [row] = rows(recovery({ jobs: { ...ok, state: 'unavailable', reason: 'OSError' } }), board());
  assert.match(row.title, /Background jobs/);
  assert.equal(row.tone, 'error');
});

test('an alert names the farm, its people, the time and one step', () => {
  const [row] = rows(recovery(), board([signal()]));
  assert.deepEqual(row.farms, ['farm_a']);
  assert.equal(row.people, '3 people');
  assert.equal(row.since, '2026-12-29T09:00:00+00:00');
  assert.equal(row.view, 'cases');
  assert.match(row.next, /Open a case/);
});

test('people stay unknown with a reason and are never added up twice', () => {
  assert.equal(rows(recovery(), board([signal()]), null)[0].people, 'People not known: the farm list did not load');
  const both = { ...signal('shared_sensor_failure'), farms: [...signal().farms, ...signal('x', 'farm_b').farms] };
  assert.equal(rows(recovery(), board([both]))[0].people, 'Up to 4 people');
  assert.match(rows(recovery(), board([signal('sensor_failure', 'farm_x')]))[0].people, /not known/);
});

test('a case waits quietly for the farm and returns when IT can act', () => {
  assert.deepEqual(rows(recovery(), board([signal()], [incident()])), []);
  const done = incident({ followups: { farm_a: { status: 'done', evidence: 'Battery changed' } } });
  assert.match(rows(recovery(), board([], [done]))[0].next, /close/);
  assert.match(rows(recovery(), board([], [{ ...done, reviewer: 'code:Lee' }]))[0].next, /Lee/);
  const lost = incident({ followups: { farm_a: { status: 'missing', evidence: null } } });
  assert.match(rows(recovery(), board([], [lost]))[0].title, /not been told/);
});

test('uploads, jobs and refused records each give one row', () => {
  const view = recovery({
    uploads: {
      ...ok,
      rows: [
        { path: 'records', state: 'down', checked_at: NOW },
        { path: 'photos', state: 'not_checked', checked_at: null },
      ],
      outages: [
        { path: 'records', started: '2026-12-30T08:00:00+00:00', ended: null, cause: 'check_failed', verified: true, repair_due: NOW, repair_late: false },
      ],
      photos_waiting: [],
    },
    jobs: { ...ok, rows: [{ run_id: 'j1', job: 'contract_watch', status: 'FAILED', error: 'OSError', waiting_s: 3600 }] },
    rejected: {
      ...ok,
      rows: [1, 2].map((n) => ({ reference: `r${n}`, farm_id: 'farm_a', device: 'd', at: NOW, fields: ['rain_mm'], partly_saved: true })),
    },
  });
  const found = rows(view, board());
  assert.deepEqual(found.map((r) => r.id), ['upload-records', 'upload-photos', 'job-j1', 'rejected-farm_a']);
  assert.equal(found[0].since, '2026-12-30T08:00:00+00:00');
  assert.equal(found[0].people, '7 people');
  assert.equal(found[1].since, null);
  assert.equal(found[2].since, '2026-12-30T08:00:00+00:00');
});

test('a silent sensor is listed once, as an alert and not again as an old reading', () => {
  const feeds = { ...ok, rows: [
    { farm_id: 'farm_a', device: 'farm_a-tube', state: 'stale', last_seen: NOW },
    { farm_id: 'farm_b', device: 'farm_b-tube', state: 'never_received', last_seen: null },
  ] };
  const found = rows(recovery({ feeds }), board([signal()]));
  assert.deepEqual(found.map((r) => r.id), ['alert-sensor_failurefarm_a', 'feed-never_received']);
});

test('real problems come first and every row is plain in both languages', () => {
  const view = recovery({ market: { ...ok, state: 'unavailable' }, releases: { ...ok, current: 'r1', paused: true } });
  const cases = board([signal('low_water_unconfirmed'), signal('low_water_confirmed', 'farm_b')]);
  assert.deepEqual(rows(view, cases).map((r) => r.tone), ['error', 'error', 'warning', 'warning']);
  for (const row of attention({ recovery: view, board: cases, report }, true)) {
    assert.match(row.title, /[\u1000-\u109f]/);
    assert.match(row.next, /[\u1000-\u109f]/);
    assert.match(row.people, /[\u1000-\u109f]/);
  }
});

test('no step asks IT to trade or approve farm work', () => {
  const cases = board(['low_water_confirmed', 'low_water_unconfirmed', 'shared_sensor_failure'].map((k) => signal(k)));
  for (const row of rows(recovery({ market: { ...ok, state: 'off' } }), cases))
    assert.doesNotMatch(row.next + row.action, /approve|buy|sell|pump now|sign/i);
});

test('every row says whose turn it is', () => {
  const lost = incident({ followups: { farm_a: { status: 'missing', evidence: null } } });
  assert.equal(rows(recovery(), board([signal()]))[0].turn, 'Your turn');
  assert.equal(rows(recovery(), board([], [{ ...lost, reviewer: 'code:Lee' }]))[0].turn, 'Waiting for Lee');
  const feeds = { ...ok, rows: [{ farm_id: 'farm_b', device: 'farm_b-tube', state: 'never_received', last_seen: null }] };
  assert.equal(rows(recovery({ feeds }), board())[0].turn, 'Your turn');
});

test('cases waiting for a farm are counted, so an empty list does not hide them', () => {
  assert.equal(waitingFarms(board([], [incident()])), 1);
  assert.equal(waitingFarms(board([], [incident({ status: 'resolved' })])), 0);
  assert.equal(waitingFarms(null), 0);
});

test('a closed notice stays closed until something new goes wrong', () => {
  assert.equal(stillClosed(null, []), false);
  assert.equal(stillClosed(['a', 'b'], ['a']), true);
  assert.equal(stillClosed([], []), true);
  assert.equal(stillClosed(['a'], ['a', 'c']), false);
  assert.equal(stillClosed(['a'], ['a', 'failed:recovery']), false);
});

const floodBoard = (ready: { done: string[]; by: string; at: string } | null, level: 'high' | 'watch' = 'high'): FloodBoard => ({
  farms: [{ farm_id: 'farm_a', level, flood_date: '2027-01-06', missing: [], parcels: [{ id: 'F-01', advice: { action: 'protect', text: '' }, planting: null }], ready }],
  unknown: [],
});
const floodRow = (view: FloodBoard, my = false) => attention({ recovery: recovery(), board: board(), report, floods: view }, my)[0];

test('a flood warning shows IT whether the farmer has seen it and what is left', () => {
  const unseen = floodRow(floodBoard(null));
  assert.match(unseen.title, /High flood risk from 6 Jan/);
  assert.deepEqual([unseen.tone, unseen.farms, unseen.people, unseen.view], ['error', ['farm_a'], '3 people', 'farms']);
  assert.equal(unseen.turn, 'Your turn');
  assert.match(unseen.next, /not opened the warning.*Call/);

  const started = floodRow(floodBoard({ done: ['drains'], by: 'Ann', at: NOW }));
  assert.equal(started.turn, 'Waiting for the farmer');
  assert.match(started.next, /1 of 2 steps done/);
  assert.match(started.next, /Left: Keep seed for replanting/);

  const done = floodRow(floodBoard({ done: ['drains', 'seed'], by: 'Ann', at: NOW }, 'watch'));
  assert.equal(done.tone, 'warning');
  assert.match(done.next, /All 2 steps done/);
  assert.match(floodRow(floodBoard(null), true).title, /ဇန်နဝါရီ 6/);
});

test('a flood check that failed never reads as nothing wrong', () => {
  assert.doesNotMatch(headline(0, ['floods'], false), /nothing/i);
});
