import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { everyRow, packNotice } from '../../src/features/farm-simulation/components/farmmap/evidenceNotice.ts';

const python = `
import json, sys
from agriquill import evidence_pack as e
row = {"status": "complete", "rows": 2, "voided": 1, "source": "x", "reason": None}
pack = {
  "coverage": {"complete": False, "label": "INCOMPLETE: lots, inputs", "sections": {"lots": row}},
  "shipment": e.shipment(True),
  "scope": {"farm_id": "f", "parcel": 'P "1" <b>', "from": None, "to": "2026-12-31"},
  "plot": {"farm_id": "f", "parcel": "p"},
  "lots": [{"id": "x\\ncoverage,label,complete"}],
  "receipt": {"pack_sha256": "sha256:0"},
}
json.dump([e.to_csv(pack), e.to_html(pack)], sys.stdout)
`;

test('the screen reads the same scope, counts and coverage from the CSV and the HTML file', () => {
  const root = new URL('../../../../backend/agriquill/', import.meta.url);
  const run = spawnSync('.venv312/Scripts/python.exe', ['-c', python], { cwd: root, shell: false, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr || String(run.error));
  const [csv, html] = JSON.parse(run.stdout) as [string, string];
  const seen = packNotice(csv);
  assert.deepEqual(seen, {
    complete: false,
    coverage: 'INCOMPLETE: lots, inputs',
    example: true,
    parcel: 'P "1" <b>',
    from: null,
    to: '2026-12-31',
    sections: [{ name: 'lots', rows: 2, voided: 1, failed: false }],
  });
  assert.deepEqual(packNotice(html), seen);
});

test('a file without the coverage rows gives no notice', () => {
  assert.equal(packNotice('section,field,value\r\n'), null);
});

test('records past the first page are read, and a failed page fails the whole list', async () => {
  const rows = Array.from({ length: 5 }, (_, n) => n);
  const offsets: number[] = [];
  const read = async (offset: number) => { offsets.push(offset); return rows.slice(offset, offset + 2); };
  assert.deepEqual(await everyRow(read, 2), rows);
  assert.deepEqual(offsets, [0, 2, 4]);
  await assert.rejects(everyRow(async (offset) => { if (offset) throw new Error('page two'); return [1, 2]; }, 2), /page two/);
});
