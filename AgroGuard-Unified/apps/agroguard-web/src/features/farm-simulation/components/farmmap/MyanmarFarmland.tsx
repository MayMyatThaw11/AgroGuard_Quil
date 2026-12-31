import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { FarmMapEngine } from '../../lib/farmmap/engine/engineTypes.ts';
import { CROP_NAMES, CROP_YEAR, DIVISIONS, SHARE_COLORS, SHARE_STEPS, acresText, cropsOf, divisionFacts, isDivision, toAcres, type TownProps } from '../../lib/farmmap/mmFarmland.ts';
import { useLang } from '../../lib/i18n.ts';
import { AqSectionLabel, AqStatTile } from '../aq/aqLayout.tsx';
import { AqBadge, AqButton } from '../aq/aqPrimitives.tsx';
import { DetailSection } from './detailParts.tsx';
import { RiverLegend, type Rivers } from './RiverWatch.tsx';
import { shareStyle, tintStyle } from './tint.ts';

const SHOWN_FROM = 3.9;
const SHOWN_TO = 8;

export interface Towns {
  rows: readonly TownProps[] | null;
  failed: boolean;
  retry: () => void;
}

// The map shading, the legend and the card share one load, so they cannot disagree about whether it worked.
export function useTowns(engine: FarmMapEngine | null): Towns {
  const [rows, setRows] = useState<readonly TownProps[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!engine) return undefined;
    let live = true;
    setFailed(false);
    engine.shadeTowns().then((loaded) => live && setRows(loaded), () => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [engine, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return useMemo(() => ({ rows, failed, retry }), [rows, failed, retry]);
}

export const TownsFailed: React.FC<{ onRetry: () => void }> = ({ onRetry }) => {
  const my = useLang() === 'my';
  return (
    <>
      <p className="aq-fm-note" role="alert">{my ? 'မြို့နယ် အချက်အလက် မဖွင့်နိုင်ပါ။ အင်တာနက်ကို စစ်ပြီး ပြန်စမ်းပါ။' : 'The township figures did not load. Check your connection and try again.'}</p>
      <AqButton onClick={onRetry}>{my ? 'ပြန်စမ်းရန်' : 'Try again'}</AqButton>
    </>
  );
};

interface PickerProps {
  value: string;
  onChange: (id: string | null) => void;
}

export const DivisionPicker: React.FC<PickerProps> = ({ value, onChange }) => {
  const my = useLang() === 'my';
  return (
    <select className="aq-mm-pick" aria-label={my ? 'ပြည်နယ် သို့မဟုတ် တိုင်းဒေသကြီး ရွေးရန်' : 'Choose a state or region'} value={value} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{my ? 'ပြည်နယ်/တိုင်း ရွေးရန်' : 'Choose a state or region'}</option>
      {DIVISIONS.map((d) => <option key={d.id} value={d.id}>{my ? d.my : d.name}</option>)}
    </select>
  );
};

interface LegendProps extends PickerProps {
  engine: FarmMapEngine;
  towns: Towns;
  rivers: Rivers;
  onFloods: (on: boolean) => void;
  zoom: number;
  rightOffset: number;
}

export const FarmlandLegend: React.FC<LegendProps> = ({ engine, towns, rivers, onFloods, zoom, rightOffset, value, onChange }) => {
  const my = useLang() === 'my';
  const near = zoom >= SHOWN_FROM;
  if (zoom >= SHOWN_TO) return null;
  const show = (area?: 'asean') => {
    onChange(null);
    engine.establishing(area);
  };
  return (
    <section className="aq-mm-legend" aria-label={my ? 'မြန်မာ စိုက်ပျိုးမြေ မြေပုံ' : 'Myanmar farmland map'} style={{ '--aq-fm-controls-right': `${rightOffset}px` } as React.CSSProperties}>
      <div className="aq-mm-area">
        <button type="button" aria-pressed={near} onClick={() => show()}>{my ? 'မြန်မာ' : 'Myanmar'}</button>
        <button type="button" aria-pressed={!near} onClick={() => show('asean')}>{my ? 'အာဆီယံ' : 'ASEAN'}</button>
      </div>
      {near ? (
        <>
          <div className="aq-mm-area">
            <button type="button" aria-pressed={!rivers.on} onClick={() => onFloods(false)}>{my ? 'စိုက်ပျိုးမြေ' : 'Cropland'}</button>
            <button type="button" aria-pressed={rivers.on} onClick={() => onFloods(true)}>{my ? 'မြစ်နှင့် ရေကြီးမှု' : 'Rivers and floods'}</button>
          </div>
          {towns.failed ? <TownsFailed onRetry={towns.retry} /> : rivers.on ? <RiverLegend rivers={rivers} /> : <>
          <p className="aq-mm-title">{my ? 'မြို့နယ်အလိုက် စိုက်ပျိုးမြေ ရာခိုင်နှုန်း' : 'Share of each township that is cropland'}</p>
          <div className="aq-mm-scale">
            {SHARE_COLORS.map((color, i) => (
              <span key={color}>
                <i style={tintStyle(color)} aria-hidden="true" />
                {i === 0 ? `<${SHARE_STEPS[0]}%` : i === SHARE_STEPS.length ? `${SHARE_STEPS[i - 1]}%+` : `${SHARE_STEPS[i - 1]}–${SHARE_STEPS[i]}`}
              </span>
            ))}
          </div>
          </>}
          {value || rivers.on ? null : (
            <>
              <DivisionPicker value={value} onChange={onChange} />
              <p className="aq-mm-source">{my ? 'ဂြိုဟ်တု မြေပုံ၊ ESA WorldCover 2021' : 'Satellite map, ESA WorldCover 2021'}</p>
            </>
          )}
        </>
      ) : null}
    </section>
  );
};

export const DivisionDetail: React.FC<{ id: string; towns: Towns; onChange: (id: string | null) => void }> = ({ id, towns: { rows, failed, retry }, onChange }) => {
  const my = useLang() === 'my';
  const division = DIVISIONS.find((d) => d.id === id);
  if (!division || !isDivision(id)) return null;
  const facts = rows ? divisionFacts(rows, id) : null;
  const crops = cropsOf(id);
  const most = crops[0].acres;
  return (
    <>
      <DetailSection className="is-head">
        <h2 className="aq-title" tabIndex={-1}>{my ? division.my : division.name}</h2>
        <DivisionPicker value={id} onChange={onChange} />
      </DetailSection>
      <DetailSection>
        <AqSectionLabel aside={CROP_YEAR}>{my ? 'အများဆုံး စိုက်သော သီးနှံများ' : 'Most planted crops'}</AqSectionLabel>
        <ol className="aq-mm-bars">
          {crops.map(({ crop, acres }) => (
            <li key={crop}>
              <span>{CROP_NAMES[crop][my ? 'my' : 'en']}</span>
              <b>{acresText(acres, my)}</b>
              <i aria-hidden="true"><i style={shareStyle(SHARE_COLORS[3], (acres / most) * 100)} /></i>
            </li>
          ))}
        </ol>
        <p className="aq-fm-note">{my ? 'တရားဝင် စိုက်ဧက၊ ရာသီအားလုံးပေါင်း။ တစ်နှစ် နှစ်ကြိမ်စိုက်သော လယ်ကို နှစ်ကြိမ် ရေတွက်ထားသည်။ လက်ဖက်၊ ကော်ဖီနှင့် ရာဘာ မပါဝင်ပါ။ ၎င်းတို့၏ ဇယားများ စစ်ဆေးမှု မအောင်မြင်သေးပါ။' : 'Official sown area, all seasons added, so a field planted twice counts twice. Tea, coffee and rubber are left out because their tables have not passed our checks.'}</p>
      </DetailSection>
      <DetailSection>
        <AqSectionLabel aside="2021">{my ? 'စိုက်ပျိုးမြေ အများဆုံး မြို့နယ်များ' : 'Townships with the most cropland'}</AqSectionLabel>
        {failed ? <TownsFailed onRetry={retry} /> : !facts ? <p className="aq-fm-note" role="status">{my ? 'မြို့နယ်များ ဖွင့်နေသည်…' : 'Loading townships…'}</p> : (
          <>
            <div className="aq-fm-tiles">
              <AqStatTile label={my ? 'စိုက်ပျိုးမြေ' : 'Cropland'} value={acresText(toAcres(facts.cropHa), my)} />
              <AqStatTile label={my ? 'မြေအားလုံး၏' : 'Share of all land'} value={`${facts.share}%`} />
            </div>
            <ol className="aq-mm-bars">
              {facts.top.map((t) => (
                <li key={t.id}>
                  <span>{(my && t.my) || t.name}</span>
                  <b>{acresText(toAcres(t.cropHa ?? 0), my)}</b>
                  <small>{my ? `မြေ၏ ${t.share}%` : `${t.share}% of its land`}</small>
                </li>
              ))}
            </ol>
            <p className="aq-fm-note">{my ? `မြို့နယ် ${facts.count} ခုကို ဂြိုဟ်တုဖြင့် တိုင်းထားသည်။ စိုက်ထားသော မြေပမာဏကို ပြပြီး မည်သည့်သီးနှံ စိုက်သည်ကို မပြပါ။` : `Measured by satellite across ${facts.count} townships. It shows how much land is farmed, not which crop grows there.`}</p>
          </>
        )}
      </DetailSection>
      <DetailSection>
        <AqSectionLabel>{my ? 'အချက်အလက် ရင်းမြစ်များ' : 'Where the figures come from'}</AqSectionLabel>
        <p className="aq-mm-badges"><AqBadge>{my ? 'တရားဝင်' : 'Official'}</AqBadge> <a className="aq-link" href="https://www.mmsis.gov.mm/" target="_blank" rel="noreferrer">{my ? 'ဗဟိုစာရင်းအင်းအဖွဲ့ (CSO)၊ ဇယား 3.03' : 'Central Statistical Organization, table 3.03'}</a></p>
        <p className="aq-mm-badges"><AqBadge>{my ? 'ဂြိုဟ်တု' : 'Satellite'}</AqBadge> <a className="aq-link" href="https://esa-worldcover.org/" target="_blank" rel="noreferrer">ESA WorldCover 2021</a></p>
        <p className="aq-mm-badges"><AqBadge>{my ? 'နယ်နိမိတ်' : 'Borders'}</AqBadge> <a className="aq-link" href="https://www.geoboundaries.org/" target="_blank" rel="noreferrer">geoBoundaries 2019</a></p>
      </DetailSection>
    </>
  );
};
