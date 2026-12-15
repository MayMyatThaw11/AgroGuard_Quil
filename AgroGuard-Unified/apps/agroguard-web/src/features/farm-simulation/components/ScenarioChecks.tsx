import React from 'react';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import type { ContractReport } from '../lib/useContractLint';

export interface CheckProps {
  report: ContractReport;
  onLine: (line: number) => void;
  filter?: string;
}

export function ScenarioChecks({ report, onLine, filter }: CheckProps) {
  const findings = report.diagnostics.filter(d => !filter || filter === d.severity);
  const empty = report.status === 'offline' ? 'Verifier unavailable. Retry when the farm API is reachable.'
    : report.status === 'checking' ? 'Waiting for the farm API…'
    : filter ? 'No findings in this category.'
    : report.tone === 'valid' ? 'The verifier returned no findings.' : 'Invalid scenario. No details returned.';
  return (
    <>
      <div className="wb-section">
        <h2 role="status" data-tone={report.tone}>{report.label}
          {report.errors > 0 && report.warnings > 0 && ' · ' + report.warnings + (report.warnings === 1 ? ' warning' : ' warnings')}
        </h2>
        <button className="wb-button" disabled={report.status === 'checking'} onClick={report.retry}>
          <RefreshCw size={15} /> Run again
        </button>
      </div>
      {findings.length === 0 && <p>{empty}</p>}
      {findings.map((d, index) => (
        <button key={index} className="wb-finding" onClick={() => onLine(d.line)}>
          <span><b data-tone={d.severity === 'ERROR' ? 'error' : 'warning'}>{d.severity === 'ERROR' ? 'Error' : 'Warning'}</b>
            <small>{d.code}</small></span>
          <span>{d.message}{d.recommendation && <small>{d.recommendation}</small>}</span>
          <span>Line {d.line} <ArrowUpRight size={15} /></span>
        </button>
      ))}
    </>
  );
}
