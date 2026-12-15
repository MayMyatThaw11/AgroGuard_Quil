import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scenarioReport, exampleInputLine, lineRange } from '../../src/features/farm-simulation/lib/scenarioReport.ts';

test('the status bar counts actual error and warning diagnostics separately', () => {
  const warning = { code: 'W', severity: 'WARNING' as const, line: 2, column: 1, message: 'Review', recommendation: '' };
  const report = scenarioReport('ready', false, [warning, { ...warning, severity: 'ERROR' }]);
  assert.equal(report.errors, 1);
  assert.equal(report.warnings, 1);
  assert.equal(report.tone, 'error');
  assert.equal(scenarioReport('ready', true, [warning]).tone, 'warning');
});

test('pending, unreachable and invalid contracts never show a successful check', () => {
  assert.equal(scenarioReport('checking', null, []).tone, 'pending');
  assert.equal(scenarioReport('offline', null, []).tone, 'offline');
  assert.equal(scenarioReport('ready', false, []).tone, 'error');
  assert.equal(scenarioReport('ready', true, []).tone, 'valid');
});

test('the example fix only targets the source field and jump selects the actual line', () => {
  const text = '// synthetic_urea\nname: "synthetic_urea"\n  source: "synthetic_urea"\n}';
  assert.equal(exampleInputLine(text), 3);
  assert.equal(exampleInputLine('// source: "synthetic_urea"'), 0);
  assert.equal(text.slice(...lineRange(text, 3)), '  source: "synthetic_urea"');
  assert.deepEqual(lineRange(text, 100), [text.length - 1, text.length]);
  assert.deepEqual(lineRange('', 0), [0, 0]);
});
