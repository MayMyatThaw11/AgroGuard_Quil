import React, { useEffect, useRef, useState } from 'react';
import { Activity, CircleAlert, Database, FileCheck2, RefreshCw, X } from 'lucide-react';
import { backendHealthy } from '../lib/api';
import type { ContractReport } from '../lib/useContractLint';

interface StatusBarProps {
  scenarioLabel: string;
  report: ContractReport;
  onOpenOutputDrawer: () => void;
  drawerOpen: boolean;
}

export function StatusBar({ scenarioLabel, report, onOpenOutputDrawer, drawerOpen }: StatusBarProps) {
  const [health, setHealth] = useState<'checking' | 'online' | 'offline'>('checking');
  const [open, setOpen] = useState(false);
  const sources = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    let pending = false;
    async function check() {
      if (pending || document.hidden) return;
      pending = true;
      const ok = await backendHealthy();
      if (alive) setHealth(ok ? 'online' : 'offline');
      pending = false;
    }
    void check();
    const timer = window.setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!sources.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const Icon = report.status === 'checking' ? RefreshCw : report.tone === 'valid' ? FileCheck2 : CircleAlert;
  return (
    <footer className="aq-status" aria-label="Workspace Status Bar">
      <span className="aq-health" data-tone={health === 'online' ? 'valid' : health} role="status">
        <Activity size={16} />
        <span><span className="aq-wide">Farm </span>API {health}</span>
      </span>
      <span className="aq-standard">Preset <b>{scenarioLabel.replaceAll('_', ' ')}</b></span>
      <button type="button" data-tone={report.tone} onClick={onOpenOutputDrawer}
        aria-expanded={drawerOpen} title="Scenario diagnostics (Ctrl + J)">
        <Icon size={16} />
        <span className="aq-wide">Scenario</span> {report.label}
        {report.errors > 0 && report.warnings > 0 && <span className="aq-wide"> · {report.warnings} {report.warnings === 1 ? 'warning' : 'warnings'}</span>}
      </button>
      <div ref={sources}>
        <button ref={trigger} type="button" aria-expanded={open} aria-label="Data sources"
          onClick={() => setOpen(!open)}>
          <Database size={15} /><span>Sources</span>
        </button>
        {open && (
          <section className="aq-sources" aria-label="Data sources">
            <button aria-label="Close sources" onClick={() => { setOpen(false); trigger.current?.focus(); }}><X size={16} /></button>
            <h2>Data sources</h2>
            <p>API status checks the farm service every 30 seconds while this tab is visible. Each data provider has its own availability.</p>
            <p>The scenario check covers the editor draft. The preset uses {scenarioLabel.replaceAll('_', ' ')}. A check cannot certify a farm.</p>
            <p>Replay and example parcels use illustrative data. See each field’s source labels for recorded readings and forecasts.</p>
          </section>
        )}
      </div>
    </footer>
  );
}
