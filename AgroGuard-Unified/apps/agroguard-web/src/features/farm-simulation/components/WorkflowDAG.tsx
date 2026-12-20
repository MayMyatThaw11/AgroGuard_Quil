import React, { useState } from 'react';
import type { AseanPreset } from '../types';
import { WIND_CEILING_MS } from '../lib/safety';
import { SeasonCalendar } from './SeasonCalendar';

interface WorkflowDAGProps {
  activePreset: AseanPreset;
  currentDay: number;
  onSelectDay: (day: number) => void;
  gate: number;
  valve: boolean;
  reference: string;
  wind: number;
  drone: boolean;
  fieldLabel?: string;
  calendar: boolean;
  onToggleControls: () => void;
}

export function WorkflowDAG({ activePreset, currentDay, onSelectDay, gate, valve, reference, wind, drone,
  calendar, fieldLabel, onToggleControls }: WorkflowDAGProps) {
  const [snapshot, setSnapshot] = useState<string>();
  const key = JSON.stringify([activePreset.id, reference, gate, valve, wind, drone]);
  const reviewed = snapshot === key;
  const blocked = !Number.isFinite(wind) || wind > WIND_CEILING_MS;
  const steps = [
    ['Reference wind', Number.isFinite(wind) ? wind.toFixed(1) + ' m/s' : 'Unavailable', reference + ' · Example reading'],
    ['Water path', valve && gate > 0 ? 'Path open' : 'Path closed',
      'Sluice gate at ' + gate + ' cm with the irrigation valve ' + (valve ? 'open.' : 'closed.')],
    ['Drone preview', blocked ? 'Held' : drone ? 'Enabled' : 'Off',
      'Example wind limit of ' + WIND_CEILING_MS + ' m/s. This check alone cannot establish flight safety.'],
    ['Simulation output', 'Preview only', 'No water volume, field coverage or device action is inferred.'],
  ];
  return (
    <section key={String(calendar)} className="wb-page">
      <div className="wb-content">
        {fieldLabel && <strong>{fieldLabel} · Scenario day {currentDay}</strong>}
        {calendar ? <SeasonCalendar currentDay={currentDay} onSelectDay={onSelectDay} presetCountry={activePreset.country} /> : <>
          <small>Preset · {activePreset.country} · Day {currentDay} · Simulation only</small>
          <h1>Equipment preview</h1>
          <p>Adjust the virtual controls, then check how the settings affect the water path and drone state.</p>
          <div className="wb-actions">
            <button className="wb-primary" onClick={() => setSnapshot(key)} disabled={reviewed}>
              {reviewed ? 'Preview updated' : 'Run preview'}
            </button>
            <button className="wb-button wb-mobile" onClick={onToggleControls}>Adjust controls</button>
          </div>
          <ol className="wb-steps" aria-label="Pipeline steps" aria-live="polite">
            {steps.map(([title, result, detail], index) => (
              <li key={title}>
                <b>{index + 1}</b>
                <div><h2>{title}</h2><p>{detail}</p></div>
                <strong>{index === 0 || reviewed ? result : 'Pending'}</strong>
              </li>
            ))}
          </ol>
        </>}
      </div>
    </section>
  );
}
