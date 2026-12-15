import React from 'react';
import { Waves } from 'lucide-react';
import type { FarmRisk } from '../../lib/api.ts';
import type { Loaded } from '../../lib/farmmap/farmLive.ts';
import { FARMER_STEPS_M, FLOOD_WORD, WHAT_IF, type FieldHeights, type FloodBasis, type FloodClass } from '../../lib/farmview/flood.ts';
import type { Favor } from '../../lib/farmmap/surroundings.ts';
import { useT } from '../../lib/i18n.ts';

interface FloodPanelProps {
  own: boolean;
  risk: Loaded<FarmRisk | null>;
  notes: readonly Favor[];
  depth: number;
  onDepth: (m: number) => void;
  heights: FieldHeights | null;
  basis: FloodBasis;
  onBasis: (basis: FloodBasis) => void;
  result: FloodClass | null;
  errorM: number;
}

const round = (m: number) => (Math.abs(m) < 10 ? m.toFixed(1) : String(Math.round(m)));
const RESULT_KEY = {
  dry: 'farmMap.farmView.flood.result.dry',
  may: 'farmMap.farmView.flood.result.may',
  likely: 'farmMap.farmView.flood.result.likely',
} as const;

export const FloodPanel: React.FC<FloodPanelProps> = ({ own, risk, notes, depth, onDepth, heights, basis, onBasis, result, errorM }) => {
  const t = useT();
  const flood = risk.status === 'ready' ? risk.value : null;
  return (
    <details className="aq-fm-replica-flood" onToggle={e => { if (!e.currentTarget.open) onDepth(0); }}>
      <summary><Waves size={13} aria-hidden="true" /> {t('farmMap.farmView.flood.title')}</summary>
      <div>
        {own && risk.status === 'error' && <p>{t('farmMap.farmView.flood.failed')}</p>}
        {own && flood && <p data-level={flood.level}>{t('farmMap.farmView.flood.risk', { level: t(FLOOD_WORD[flood.level]) })}</p>}
        {heights ? (
          <>
            <div className="fv-line">
              <strong>{t('fieldLab.impact')}</strong>
              <output>{depth.toFixed(2)} m</output>
            </div>
            <div className="fv-rise">
              {[0, ...FARMER_STEPS_M].map(m => (
                <button type="button" key={m} aria-pressed={depth === m} onClick={() => onDepth(m)}>{m} m</button>
              ))}
            </div>
            <input type="range" aria-label={t('farmMap.farmView.flood.rise')} aria-valuetext={depth + ' m'}
              value={depth} min={WHAT_IF.min} max={WHAT_IF.max} step={WHAT_IF.step}
              onChange={e => onDepth(e.target.valueAsNumber)} />
            <label className="fv-stack">
              {t('farmMap.farmView.flood.basis')}
              <select value={basis} onChange={e => { onDepth(0); onBasis(e.target.value as FloodBasis); }}>
                <option value="river">{t('fieldLab.lowPoint')} · {round(heights.min)} m</option>
                <option value="sea">{t('farmMap.farmView.flood.basisSea')}</option>
              </select>
            </label>
            {result && <strong data-flood={result} role="status">{t(RESULT_KEY[result], { rise: depth })}</strong>}
            <small>{t('farmMap.farmView.flood.whatIfNote')}</small>
            <details>
              <summary>{t('farmMap.farm.elevation')} · {round(heights.median)} m</summary>
              <p>{t('farmMap.farmView.flood.height', { median: round(heights.median), min: round(heights.min), max: round(heights.max), err: errorM })}</p>
              {notes.map(n => <p key={n.kind + n.text}>{n.text}</p>)}
            </details>
          </>
        ) : <p>{t('farmMap.farmView.flood.noHeight')}</p>}
      </div>
    </details>
  );
};
