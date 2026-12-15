import React from 'react';
import { PanelRightClose } from 'lucide-react';
import type { AseanPreset, GoogleEarthLandParcel } from '../types';
import { getGrowthStage, SEASON_DAYS } from '../lib/metrics';
import type { ContractReport } from '../lib/useContractLint';

interface ContextInspectorProps {
  parcel: GoogleEarthLandParcel;
  activePreset: AseanPreset;
  currentDay: number;
  report: ContractReport;
  onClose: () => void;
  onOpenPerformance: () => void;
}

export function ContextInspector({ parcel, activePreset, currentDay, report, onClose, onOpenPerformance }: ContextInspectorProps) {
  const { lat, lon } = parcel.centroid;
  return (
    <aside className="wb-menu wb-inspector" aria-label="Context Inspector">
      <div className="wb-section">
        <h2>Example parcel</h2>
        <button className="wb-icon" onClick={onClose} aria-label="Collapse Inspector">
          <PanelRightClose size={18} />
        </button>
      </div>
      <h3>{parcel.name}</h3>
      <p>{parcel.region} · {parcel.country}</p>
      <dl className="wb-facts">
        <div><dt>Area</dt><dd>{parcel.areaHectares.toFixed(2)} ha</dd></div>
        <div><dt>Centroid</dt><dd>
          {Math.abs(lat).toFixed(4)}°{lat < 0 ? 'S' : 'N'}<br />
          {Math.abs(lon).toFixed(4)}°{lon < 0 ? 'W' : 'E'}
        </dd></div>
        <div><dt>Elevation</dt><dd>{parcel.elevationM.mean} m</dd></div>
        <div><dt>Wind</dt><dd>{parcel.weather.windSpeedMs.toFixed(1)} m/s</dd></div>
        <div><dt>Soil series</dt><dd>{parcel.soilSeries}</dd></div>
      </dl>
      <h3>Preset · {activePreset.country}</h3>
      <p>{activePreset.crop} · {activePreset.variety}</p>
      <dl className="wb-facts">
        <div><dt>Yield target</dt><dd>{activePreset.targetYield} t/ha</dd></div>
        <div><dt>Replay day</dt><dd>{currentDay} / {SEASON_DAYS}<br />{getGrowthStage(currentDay)}</dd></div>
        <div><dt>Standard</dt><dd>{activePreset.standard.replaceAll('_', ' ')}</dd></div>
      </dl>
      <p>The parcel and preset are separate examples. Both can differ from the editor draft.</p>
      <button className="wb-button" onClick={onOpenPerformance}>Scenario checks · {report.label}</button>
    </aside>
  );
}
