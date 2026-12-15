import type { LintDiagnostic } from './api.ts';

export type LintStatus = 'checking' | 'ready' | 'offline';

export function scenarioReport(status: LintStatus, valid: boolean | null, diagnostics: LintDiagnostic[]) {
  const errors = diagnostics.filter(item => item.severity === 'ERROR').length;
  const warnings = diagnostics.filter(item => item.severity === 'WARNING').length;
  const tone = status === 'checking' ? 'pending' : status === 'offline' ? 'offline'
    : errors || !valid ? 'error' : warnings ? 'warning' : 'valid';
  const label = tone === 'pending' ? 'Checking' : tone === 'offline' ? 'Unchecked'
    : tone === 'error' ? (errors ? errors + (errors === 1 ? ' error' : ' errors') : 'Invalid')
    : tone === 'warning' ? warnings + (warnings === 1 ? ' warning' : ' warnings') : 'No issues';
  return { status, diagnostics, errors, warnings, tone, label };
}

export function exampleInputLine(text: string) {
  return text.split('\n').findIndex(line => /^\s*source\s*:\s*"synthetic_urea"\s*(?:\/\/.*)?$/.test(line)) + 1;
}

export function lineRange(text: string, line: number): [number, number] {
  const lines = text.split('\n');
  const index = Math.max(0, Math.min(line - 1, lines.length - 1));
  const start = lines.slice(0, index).reduce((sum, value) => sum + value.length + 1, 0);
  return [start, start + lines[index].length];
}
