import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import {
  getFarmReport,
  getFarmReportCsv,
  getNationalAccounts,
  recordFarmReturn,
  resolveIncident,
  reviewFarmRegion,
} from '../../src/features/farm-simulation/lib/api.ts';
import {
  adminProblem,
  areaText,
  caseState,
  farmsOf,
  harvestText,
  reasonText,
  tonnesText,
} from '../../src/features/farm-simulation/components/admin/adminText.ts';
import { ApiError, BusyError } from '../../src/features/farm-simulation/lib/apiError.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function record(body: string) {
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(body, { status: 200 });
  }) as typeof fetch;
  return calls;
}

test('admin calls use the agreed paths and escape names', async () => {
  const calls = record('{}');
  await getFarmReport();
  await getNationalAccounts({ period: '2025-04/2026-03', price_basis: 'current' });
  await reviewFarmRegion('farm/a', 'bago', 'checked');
  await resolveIncident('case 1', 'sensor fixed');
  assert.deepEqual(
    calls.map((c) => `${c.init?.method ?? 'GET'} ${c.url}`),
    [
      'GET /api/v1/agriquill/admin/report',
      'GET /api/v1/agriquill/admin/national-accounts?period=2025-04%2F2026-03&price_basis=current',
      'PUT /api/v1/agriquill/admin/report/farms/farm%2Fa/region',
      'POST /api/v1/agriquill/admin/incidents/case%201/resolve',
    ]
  );
});

test('the export is returned as text', async () => {
  record('farm_id,name\r\n');
  assert.equal(await getFarmReportCsv(), 'farm_id,name\r\n');
});

test('unknown figures are named and never shown as zero', () => {
  assert.equal(tonnesText(null, false), 'Not known');
  assert.equal(areaText(null, false), 'Not known');
  assert.equal(harvestText({}, false), 'None recorded');
  assert.equal(harvestText({ rice_lowland: 4000 }, false), 'rice lowland 4,000 kg');
  assert.equal(tonnesText(15, false), '15 t');
});

test('every reason has plain words in both languages', () => {
  for (const code of ['no_official_release_imported', 'no_complete_farm_returns', 'region_not_reviewed', 'sector_differs']) {
    assert.notEqual(reasonText(code, false), code);
    assert.match(reasonText(code, true), /[\u1000-\u109f]/);
  }
  assert.equal(reasonText('something_new', false), 'something new');
});

test('a load problem says what to do next', () => {
  assert.match(adminProblem(new ApiError('no', 403), false), /IT accounts/);
  assert.match(adminProblem(new BusyError(503, 5), false), /busy/);
  assert.match(adminProblem(new TypeError('fetch failed'), false), /connection/);
  assert.equal(adminProblem(new ApiError('no newer good reading from farm_b', 409), false), 'This case cannot be closed yet. No newer good reading from: farm_b');
});

test('an alert already in a case is not offered as a new case', () => {
  const alert = (...devices: string[]) => ({ id: 's', kind: 'sensor_failure', source: null, since: '', farms: [{ farm_id: 'farm_a', devices }] });
  const open = { ...alert('d1'), status: 'open' as const, revision: 1, reviewer: 'code:May', opened_at: '', followups: {}, timeline: [] };
  assert.deepEqual(caseState(alert('d1'), [open]), { found: open, covered: true });
  assert.deepEqual(caseState(alert('d1', 'd2'), [open]), { found: open, covered: false });
  assert.deepEqual(caseState(alert('d1'), [{ ...open, status: 'resolved' }]), { found: undefined, covered: false });
  assert.deepEqual(caseState({ ...alert('d1'), kind: 'low_water_confirmed' }, [open]), { found: undefined, covered: false });
});

test('a refusal is explained in the language of the reader', () => {
  const refused = (message: string, status = 409) => adminProblem(new ApiError(message, status), true);
  for (const message of [
    'no newer good reading from farm_b',
    'this case changed, load it again',
    'this case is already closed',
    'this alert is no longer active',
    'this job is already running',
    'unknown farm or parcel for farm_a',
  ])
    assert.match(refused(message), /[\u1000-\u109f]/, message);
  assert.match(refused('no newer good reading from farm_b, farm_c'), /farm_b, farm_c/);
  assert.match(refused('only the assigned reviewer can close this case', 403), /တာဝန်ခံ/);
  assert.match(adminProblem(new ApiError('only the assigned reviewer can close this case', 403), false), /assigned reviewer/);
});

test('every enrolled farm can be chosen, placed or not', () => {
  const farm = (farm_id: string) => ({ farm_id });
  const report = { countries: [{ regions: [{ farms: [farm('farm_b')] }] }], unlocated: { farms: [farm('farm_a')] } };
  assert.deepEqual(farmsOf(report as never).map((f) => f.farm_id), ['farm_a', 'farm_b']);
});

test('an unknown amount is sent as unknown and never as zero', async () => {
  const calls = record('{}');
  await recordFarmReturn({ farm_id: 'farm_a', period: '2026', price_basis: 'current', output_mmk: 9, intermediate_mmk: null, source: 'book' });
  assert.equal(JSON.parse(String(calls[0].init?.body)).intermediate_mmk, null);
});

test('a raw validation message is never shown to a person', () => {
  for (const [message, status] of [
    ['Field required', 422],
    ['Input should be a valid number, unable to parse string as a number', 422],
    ['[{"type":"missing"}]', 422],
    ['Internal detail', 409],
  ] as const)
    for (const my of [false, true]) {
      const shown = adminProblem(new ApiError(message, status), my);
      assert.ok(!shown.includes(message), shown);
      assert.ok(shown.length > 10);
    }
});
