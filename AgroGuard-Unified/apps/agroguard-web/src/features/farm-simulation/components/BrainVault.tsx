import React from 'react';
import type { AseanPreset } from '../types';
import { organicPremiumPerHa } from '../data/presets';

interface BrainVaultProps {
  activePreset: AseanPreset;
  selection: string;
  onReview: () => void;
}

export function BrainVault({ activePreset: preset, selection, onReview }: BrainVaultProps) {
  const standard = selection === 'standard';
  const harvest = selection === 'harvest';
  const figures = [
    ['Yield target', preset.targetYield + ' t/ha'],
    ['Example premium', '$' + Math.round(organicPremiumPerHa(preset)) + '/ha'],
    ['Water reduction', preset.waterReduction + '%'],
    ['Methane reduction', preset.ch4Reduction + '%'],
  ];
  return (
    <article key={selection} className="wb-page wb-notes">
      <div className="wb-content">
        <small>{preset.country} · {preset.region} · Example preset</small>
        <h1>{standard ? 'Standard & inputs' : harvest ? 'Harvest records' : preset.crop}</h1>
        <p>{preset.variety}</p>
        {standard ? <>
          <h2>Target standard</h2>
          <p>{preset.standard.replaceAll('_', ' ')}</p>
          <h2>Review the scenario</h2>
          <p>Check the input source in the editor and review each warning against local evidence.
            Values marked TO VERIFY still need a source. Only an authorised certifier can confirm compliance.</p>
          <button className="wb-button" onClick={onReview}>Review scenario checks</button>
        </> : harvest ? <>
          <h2>Before recording a sale</h2>
          <p>Match the parcel and harvest date to a weigh ticket. Record the lot, moisture basis, buyer, grade and actual price.</p>
          <h2>Evidence for this example</h2>
          <p>No harvest receipts are attached to this note. The preset target of {preset.targetYield} t/ha cannot establish a delivered quantity or revenue.</p>
        </> : <>
          <h2>Planning assumptions</h2>
          <dl className="wb-facts">{figures.map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <p>These illustrative figures come from the preset. They do not measure the field or predict its performance.</p>
          <h2>What to verify</h2>
          <p>Compare the yield target with weighed harvests, confirm any premium with a buyer and document the baseline for water and methane comparisons.</p>
          <details><summary>Preset fields</summary><pre>{JSON.stringify(preset, null, 2)}</pre></details>
        </>}
      </div>
    </article>
  );
}
