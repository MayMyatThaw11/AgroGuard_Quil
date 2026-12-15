import React, { useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { ScenarioChecks, type CheckProps } from './ScenarioChecks';

const tabs = { problems: 'Problems', tests: 'Tests', logs: 'Logs', receipts: 'Tool receipts', terminal: 'Terminal' };
export type OutputDrawerTab = keyof typeof tabs;

interface OutputDrawerProps extends CheckProps {
  onClose: () => void;
  activeTab: OutputDrawerTab;
  onSelectTab: (tab: OutputDrawerTab) => void;
  latest: string | null;
  onTests: () => void;
}

export function OutputDrawer({ onClose, activeTab, onSelectTab, report, onLine, latest, onTests }: OutputDrawerProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className="wb-output" data-expanded={expanded} aria-label="Scenario output"
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
      <div className="wb-bar">
        <nav aria-label="Output panels">
          {(Object.keys(tabs) as OutputDrawerTab[]).map(id =>
            <button key={id} aria-pressed={activeTab === id} onClick={() => onSelectTab(id)}>{tabs[id]}</button>)}
        </nav>
        <button className="wb-icon" onClick={() => setExpanded(!expanded)} aria-label={expanded ? 'Restore output' : 'Expand output'}>
          {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
        <button className="wb-icon" onClick={onClose} aria-label="Close output"><X size={17} /></button>
      </div>
      <div key={activeTab} className="wb-output-body">
        {activeTab === 'problems' && <ScenarioChecks report={report} onLine={onLine} />}
        {activeTab === 'tests' && <>
          <p>Scenario verifier · {report.label}. No benchmark or integration test results are attached.</p>
          <button className="wb-button" onClick={onTests}>Open scenario tests</button>
        </>}
        {activeTab === 'logs' && <p>{latest ?? 'No simulation or data requests recorded yet.'}</p>}
        {activeTab === 'receipts' && <p>No tool receipts attached to this session.</p>}
        {activeTab === 'terminal' && <pre>{['Scenario verifier · ' + report.label,
          ...report.diagnostics.map(d => [d.code, 'Line ' + d.line, d.message].join(' · '))].join('\n')}</pre>}
      </div>
    </section>
  );
}
