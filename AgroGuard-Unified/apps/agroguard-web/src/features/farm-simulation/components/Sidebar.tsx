import React from 'react';
import { BookOpen, CalendarDays, FileCode, FlaskConical, Layers, NotebookText, Users, X } from 'lucide-react';
import type { ActivityDestination } from './ActivityBar';
import { INITIAL_AI_AGENTS } from '../lib/agents/agentSystem';
import type { ContractReport } from '../lib/useContractLint';
import { WIND_CEILING_MS } from '../lib/safety';

interface SidebarProps {
  destination: ActivityDestination;
  selection: string;
  onSelect: (value: string) => void;
  onClose: () => void;
  file: string;
  report: ContractReport;
  mcpValveOpen: boolean;
  onToggleValve: () => void;
  sluiceGateHeight: number;
  onChangeSluiceGate: (height: number) => void;
  droneSimulated: boolean;
  onDispatchDrone: () => void;
  windSpeedMs: number;
}

export function Sidebar({
  destination, selection, onSelect, onClose, file, report, mcpValveOpen, onToggleValve,
  sluiceGateHeight, onChangeSluiceGate, droneSimulated, onDispatchDrone, windSpeedMs,
}: SidebarProps) {
  const windBlocked = !Number.isFinite(windSpeedMs) || windSpeedMs > WIND_CEILING_MS;
  const item = (id: string, label: string, icon: React.ReactNode, detail?: string) => (
    <button key={id} className="wb-item" aria-pressed={selection === id} onClick={() => onSelect(id)}>
      {icon}<span>{label}{detail && <small>{detail}</small>}</span>
    </button>
  );
  return (
    <aside className="wb-menu" aria-label="Primary Sidebar">
      <div className="wb-section">
        <h2>{{ explorer: 'Scenario', workflows: 'Simulation', agents: 'Farm crew', tests: 'Diagnostics',
          knowledge: 'Field notes', agronomy: '', spatial: '', operations: '' }[destination]}</h2>
        <button className="wb-icon" onClick={onClose} aria-label="Close sidebar"><X size={16} /></button>
      </div>
      {destination === 'explorer' && <>
        {item('', 'Scenario source', <FileCode size={17} />, file)}
        {item('boundary', 'Parcel reference', <Layers size={17} />, 'Example geometry')}
        <p>Changes to the script stay in this tab. Export a copy before reloading or changing presets.</p>
        <button className="wb-button" onClick={() => onSelect('tests')}>Review diagnostics</button>
      </>}
      {destination === 'workflows' && <>
        {item('', 'Hybrid farming', <Layers size={17} />)}
        {item('equipment', 'Equipment preview', <Layers size={17} />)}
        {item('calendar', 'Season calendar', <CalendarDays size={17} />)}
        {selection==="equipment" && <div className="wb-controls">
          <h3>Virtual equipment</h3>
          <label>Sluice gate <b>{sluiceGateHeight} cm</b>
            <input type="range" min="0" max="100" value={sluiceGateHeight}
              onChange={event => onChangeSluiceGate(Number(event.target.value))} />
          </label>
          <button role="switch" aria-checked={mcpValveOpen} onClick={onToggleValve}>Irrigation valve</button>
          <button role="switch" aria-checked={droneSimulated && !windBlocked}
            disabled={windBlocked} onClick={onDispatchDrone}>Drone simulation</button>
          <p>{windBlocked ? 'Drone held by the example wind check.' : 'Local preview only. No device commands are sent.'}</p>
        </div>}
      </>}
      {destination === 'agents' && <>
        {item('', 'Alerts', <Users size={17} />, INITIAL_AI_AGENTS.length + ' crew members')}
        {INITIAL_AI_AGENTS.map(agent => item(agent.id, agent.name,
          <b className="wb-initials">{agent.avatarIcon}</b>, agent.mission))}
      </>}
      {destination === 'tests' && <>
        {item('', 'All findings', <FlaskConical size={17} />, report.label)}
        {item('ERROR', 'Errors', <strong>{report.status === 'ready' ? report.errors : '–'}</strong>)}
        {item('WARNING', 'Warnings', <strong>{report.status === 'ready' ? report.warnings : '–'}</strong>)}
        <p>Choose a finding to open that line in the editor.</p>
      </>}
      {destination === 'knowledge' && <>
        {item('', 'Regional records', <BookOpen size={17} />)}
        {item('profile', 'Crop profile', <BookOpen size={17} />)}
        {item('standard', 'Standard & inputs', <NotebookText size={17} />)}
        {item('harvest', 'Harvest records', <CalendarDays size={17} />)}
      </>}
    </aside>
  );
}
