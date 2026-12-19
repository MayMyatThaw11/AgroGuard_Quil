import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { activeLocale, useT } from '../../lib/i18n.ts';
import type { FarmMapEngine } from '../../lib/farmmap/engine/engineTypes.ts';
import { assessment, largestLoss, millionMMK } from '../../lib/farmmap/floodExposure.ts';
import regions from '../../lib/farmmap/mm-admin1.json';
import { HarvestOverlay } from './HarvestOverlay.tsx';

const ordered = [...regions].sort((a,b) => (millionMMK[b.name]?.loss ?? -1) - (millionMMK[a.name]?.loss ?? -1));
const number = (n:number) => n.toLocaleString(activeLocale(), {maximumFractionDigits:1});

function Figures({name}:{name:string}) {
  const t = useT();
  const row = millionMMK[name];
  if (!row) return <p>{t('watch.unreported')}</p>;
  return <dl className="aq-loss-values">
    <div><dt>{t('watch.loss')}</dt><dd>{number(row.loss)}</dd></div>
    <div><dt>{t('watch.damage')}</dt><dd>{number(row.damage)}</dd></div>
  </dl>;
}

export function ExposurePanel({engine}:{engine:FarmMapEngine | null}) {
  const t = useT();
  return <>
    {engine && <HarvestOverlay engine={engine} historical content={name => <>
      <strong>{name}</strong>
      <span>{t('watch.flood')} · {t('watch.unit')}</span>
      <Figures name={name} />
      {name === 'Mandalay' && <p>{t('watch.separate')}</p>}
      <p>{t('watch.impact')}</p>
    </>} />}
    <header>
      <strong>{t('watch.history')}</strong>
      <p>{t('watch.unit')} · {t('watch.impact')}</p>
      <a href={assessment.url} target="_blank" rel="noreferrer">PDNA 2015 · Table 6 <ArrowUpRight size={13} aria-hidden /></a>
      <p>{t('watch.separate')}</p>
    </header>
    {ordered.map(area => {
      const row = millionMMK[area.name];
      return <article key={area.name} data-harvest-region={area.name}>
        <button type="button" disabled={!engine}
          onClick={() => engine?.fly({center:[area.lon, area.lat],zoom:7,duration:700})}>
          <strong>{area.name}</strong>
          <span>{row ? number(row.loss) : t('watch.unreported')}</span>
        </button>
        {row && <>
          <div className="aq-loss-track" aria-hidden><i style={{width:100 * row.loss / largestLoss + '%'}} /></div>
          <p>{t('watch.damage')} · {number(row.damage)}</p>
        </>}
      </article>;
    })}
    <article><strong>Nay Pyi Taw</strong><Figures name="Naypyidaw" /></article>
  </>;
}
