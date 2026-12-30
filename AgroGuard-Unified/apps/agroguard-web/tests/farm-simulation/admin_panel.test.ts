import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import {
  getFarmReport,
  getFarmReportCsv,
  getNationalAccounts,
  resolveIncident,
  reviewFarmRegion,
} from '../../src/features/farm-simulation/lib/api.ts';
import {
  adminProblem,
  areaText,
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
  await getNationalAccounts('2025-04/2026-03');
  await reviewFarmRegion('farm/a', 'bago', 'checked');
  await resolveIncident('case 1', 'sensor fixed');
  assert.deepEqual(
    calls.map((c) => `${c.init?.method ?? 'GET'} ${c.url}`),
    [
      'GET /api/v1/agriquill/admin/report',
      'GET /api/v1/agriquill/admin/national-accounts?period=2025-04%2F2026-03',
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
  assert.equal(adminProblem(new ApiError('no newer good reading from farm_b', 409), false), 'no newer good reading from farm_b');
});
