import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getRivers, type RiversEnvelope } from '../../lib/api.ts';
import type { FarmMapEngine } from '../../lib/farmmap/engine/engineTypes.ts';
import { DIVISIONS } from '../../lib/farmmap/mmFarmland.ts';
import { FLOOD_COLORS, LOW_COLORS, LOW_STEPS, RIVER_NAMES, STATION_DIVISION, lowestTowns, marksOf, stationView, watchSummary, type FloodLevel, type RiverStation } from '../../lib/farmmap/riverWatch.ts';
import { floodDay } from '../../lib/floodNotice.ts';
import { useLang } from '../../lib/i18n.ts';
import { AqSectionLabel } from '../aq/aqLayout.tsx';
import { AqBadge, AqButton } from '../aq/aqPrimitives.tsx';
import { DetailSection } from './detailParts.tsx';
import { DivisionPicker, TownsFailed, type Towns } from './MyanmarFarmland.tsx';
import { shareStyle, tintStyle } from './tint.ts';

export interface Rivers {
  on: boolean;
  setOn: (on: boolean) => void;
  replay: boolean;
  setReplay: (replay: boolean) => void;
  data: RiversEnvelope | null;
  failed: boolean;
  retry: () => void;
}

// The map dots, the legend and the card read one forecast, so they cannot disagree.
export function useRivers(engine: FarmMapEngine | null): Rivers {
  const [on, setOn] = useState(false);
  const [replay, setReplay] = useState(false);
  const [data, setData] = useState<RiversEnvelope | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    setFailed(false);
    getRivers().then((loaded) => live && setData(loaded), () => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [on, attempt]);
  useEffect(() => {
    engine?.showRivers(on ? marksOf(data?.stations ?? [], replay) : null);
  }, [engine, on, data, replay]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return useMemo(() => ({ on, setOn, replay, setReplay, data, failed, retry }), [on, replay, data, failed, retry]);
}

const WORDS: Record<FloodLevel, { en: string; my: string }> = {
  high: { en: 'High', my: 'မြင့်မား' },
  watch: { en: 'Watch', my: 'သတိထားရန်' },
  low: { en: 'Low', my: 'နည်း' },
  unknown: { en: 'No forecast', my: 'ခန့်မှန်းချက် မရှိ' },
};
const REPLAY_WORDS: Record<FloodLevel, { en: string; my: string }> = {
  high: { en: 'Over danger level', my: 'အန္တရာယ်ရေမှတ် ကျော်' },
  watch: { en: 'Within 1 m of danger', my: 'အန္တရာယ်ရေမှတ်နှင့် နီး' },
  low: { en: 'Below danger level', my: 'အန္တရာယ်ရေမှတ် အောက်' },
  unknown: WORDS.unknown,
};

export const RiverLegend: React.FC<{ rivers: Rivers }> = ({ rivers: { replay } }) => {
  const my = useLang() === 'my';
  const words = replay ? REPLAY_WORDS : WORDS;
  const levels: FloodLevel[] = replay ? ['low', 'watch', 'high'] : ['low', 'watch', 'high', 'unknown'];
  return (
    <>
      <p className="aq-mm-title">{my ? 'ပင်လယ်ရေမျက်နှာပြင်မှ ၅ မီတာအတွင်း ရှိသော မြေ' : 'Land within 5 m of sea level'}</p>
      <div className="aq-mm-scale">
        {LOW_COLORS.map((color, i) => (
          <span key={color}>
            <i style={tintStyle(color)} aria-hidden="true" />
            {i === 0 ? `<${LOW_STEPS[0]}%` : i === LOW_STEPS.length ? `${LOW_STEPS[i - 1]}%+` : `${LOW_STEPS[i - 1]}–${LOW_STEPS[i]}`}
          </span>
        ))}
      </div>
      <p className="aq-mm-title">{replay ? (my ? '၂၀၁၅ သြဂုတ် ၇ ရက် မြစ်ရေ' : 'River level, 7 August 2015') : my ? 'ရက် ၃၀ အတွင်း မြစ်ရေကြီးနိုင်ခြေ' : 'River flood outlook, next 30 days'}</p>
      <ul className="aq-mm-levels">
        {levels.map((level) => (
          <li key={level}><i style={tintStyle(FLOOD_COLORS[level])} aria-hidden="true" />{words[level][my ? 'my' : 'en']}</li>
        ))}
      </ul>
    </>
  );
};

function headline(counts: Record<FloodLevel, number>, replay: boolean, my: boolean): string {
  const total = counts.high + counts.watch + counts.low + counts.unknown;
  if (replay) return my ? `မြစ်ရေတိုင်းမြို့ ${total} မြို့တွင် ${counts.high} မြို့ အန္တရာယ်ရေမှတ် ကျော်ခဲ့သည်။` : `${counts.high} of ${total} river ${total === 1 ? 'town was' : 'towns were'} over the official danger level.`;
  if (counts.unknown === total) return my ? 'ခန့်မှန်းချက် မရရှိပါ။ အန္တရာယ် မရှိဟု မဆိုလိုပါ။' : 'There is no forecast right now. That does not mean there is no danger.';
  const missing = counts.unknown ? (my ? ` ${counts.unknown} မြို့အတွက် ခန့်မှန်းချက် မရှိပါ။` : ` ${counts.unknown} ${counts.unknown === 1 ? 'has' : 'have'} no forecast.`) : '';
  const known = total - counts.unknown;
  if (counts.high + counts.watch === 0) return (my ? `ရက် ၃၀ အတွင်း မြစ်ရေတိုင်းမြို့ ${known} မြို့တွင် မြစ်ရေကြီးရန် မမျှော်လင့်ပါ။` : `No flood flow is expected at ${known} river ${known === 1 ? 'town' : 'towns'} in the next 30 days.`) + missing;
  return (my ? `မြစ်ရေကြီးနိုင်ခြေ မြင့်မား ${counts.high} မြို့၊ သတိထားရန် ${counts.watch} မြို့။` : `Flood risk is high at ${counts.high} and needs watching at ${counts.watch} of ${known} river towns.`) + missing;
}

const Station: React.FC<{ station: RiverStation; replay: boolean }> = ({ station: s, replay }) => {
  const my = useLang() === 'my';
  const { level, fill, overCm } = stationView(s, replay);
  const metres = (cm: number) => (Math.abs(cm) / 100).toFixed(2);
  const note = replay
    ? my ? `${metres(s.gauge_2015_cm)} မီတာ၊ အန္တရာယ်ရေမှတ်ထက် ${metres(overCm)} မီတာ ${overCm > 0 ? 'မြင့်' : 'နိမ့်'}` : `${metres(s.gauge_2015_cm)} m, ${metres(overCm)} m ${overCm > 0 ? 'over' : 'below'} the danger level`
    : fill === null ? null
      : [
        s.first_date ? (my ? `စောဆုံး ${floodDay(s.first_date, true)} ရက်` : `As early as ${floodDay(s.first_date, false)}`) : null,
        my ? `ယခု ရေစီးဆင်းမှုသည် သတိထားရမည့်ပမာဏ၏ ${fill}%` : `Flow now is ${fill}% of the watch line`,
      ].filter(Boolean).join(my ? '၊ ' : '. ');
  return (
    <li>
      <span>{my ? s.my : s.name}</span>
      <b className="aq-mm-level"><i style={tintStyle(FLOOD_COLORS[level])} aria-hidden="true" />{(replay ? REPLAY_WORDS : WORDS)[level][my ? 'my' : 'en']}</b>
      {fill === null ? null : <i aria-hidden="true"><i style={shareStyle(FLOOD_COLORS[level], Math.min(100, fill))} /></i>}
      {note ? <small>{note}</small> : null}
    </li>
  );
};

export const RiverDetail: React.FC<{ rivers: Rivers; towns: Towns; division: string | null; onChange: (id: string | null) => void }> = ({ rivers, towns, division, onChange }) => {
  const my = useLang() === 'my';
  const { data, failed, retry, replay, setReplay } = rivers;
  const place = DIVISIONS.find((d) => d.id === division);
  const stations = (data?.stations ?? []).filter((s) => !division || STATION_DIVISION[s.id] === division);
  const names = [...new Set(stations.map((s) => s.river))];
  const low = towns.rows ? lowestTowns(towns.rows, division) : null;
  return (
    <>
      <DetailSection className="is-head">
        <h2 className="aq-title" tabIndex={-1}>{place ? (my ? `${place.my} မြစ်များနှင့် ရေကြီးမှု` : `Rivers and floods, ${place.name}`) : my ? 'မြစ်များနှင့် ရေကြီးမှု' : 'Rivers and floods'}</h2>
        <DivisionPicker value={division ?? ''} onChange={onChange} />
        <div className="aq-mm-area">
          <button type="button" aria-pressed={!replay} onClick={() => setReplay(false)}>{my ? 'နောက် ရက် ၃၀' : 'Next 30 days'}</button>
          <button type="button" aria-pressed={replay} onClick={() => setReplay(true)}>{my ? '၂၀၁၅ ရေကြီးမှု' : 'August 2015 flood'}</button>
        </div>
      </DetailSection>
      <DetailSection>
        {failed ? (
          <>
            <p className="aq-fm-note" role="alert">{my ? 'မြစ်ရေ ခန့်မှန်းချက် မဖွင့်နိုင်ပါ။ အန္တရာယ် မရှိဟု မဆိုလိုပါ။ အင်တာနက်ကို စစ်ပြီး ပြန်စမ်းပါ။' : 'The river forecast did not load. That does not mean there is no danger. Check your connection and try again.'}</p>
            <AqButton onClick={retry}>{my ? 'ပြန်စမ်းရန်' : 'Try again'}</AqButton>
          </>
        ) : !data ? <p className="aq-fm-note" role="status">{my ? 'မြစ်ရေ ခန့်မှန်းချက် ဖွင့်နေသည်…' : 'Loading the river forecast…'}</p> : stations.length === 0 ? (
          <p className="aq-fm-note">{my ? 'ဤဒေသတွင် ဤစာရင်းပါ မြစ်ရေတိုင်းမြို့ မရှိပါ။ ရေမကြီးနိုင်ဟု မဆိုလိုပါ။' : 'None of the river towns we follow is in this region. That does not mean it cannot flood.'}</p>
        ) : (
          <>
            <p className="aq-mm-lead">{headline(watchSummary(stations, replay), replay, my)}</p>
            {!replay && data.missing.length ? (
              <p className="aq-fm-note" role="status">{my ? 'ခန့်မှန်းချက် ဝန်ဆောင်မှု ပြဿနာ ရှိသည်။ ' : 'The forecast service had a problem. '}{data.missing.map((m) => m.reason).join(' ')} <button type="button" className="aq-link" onClick={retry}>{my ? 'ပြန်စမ်းရန်' : 'Try again'}</button></p>
            ) : null}
            {names.map((river) => (
              <React.Fragment key={river}>
                <AqSectionLabel>{my ? RIVER_NAMES[river] : `${river} River`}</AqSectionLabel>
                <ul className="aq-mm-bars">{stations.filter((s) => s.river === river).map((s) => <Station key={s.id} station={s} replay={replay} />)}</ul>
              </React.Fragment>
            ))}
          </>
        )}
      </DetailSection>
      <DetailSection>
        <AqSectionLabel>{my ? 'ပင်လယ်ရေမျက်နှာပြင်နှင့် အနီးဆုံး မြို့နယ်များ' : 'Townships closest to sea level'}</AqSectionLabel>
        {towns.failed ? <TownsFailed onRetry={towns.retry} /> : !low ? <p className="aq-fm-note" role="status">{my ? 'မြို့နယ်များ ဖွင့်နေသည်…' : 'Loading townships…'}</p> : low.length === 0 ? (
          <p className="aq-fm-note">{my ? 'ဤဒေသတွင် ပင်လယ်ရေမျက်နှာပြင်နှင့် နီးသော မြေ အလွန်နည်းသည်။ မြစ်ရေနှင့် မိုးရေကြောင့် ရေကြီးနိုင်သေးသည်။' : 'Almost no land here is close to sea level. Rivers and heavy rain can still flood it.'}</p>
        ) : (
          <ol className="aq-mm-bars">
            {low.map((t) => (
              <li key={t.id}>
                <span>{(my && t.my) || t.name}</span>
                <b>{t.low}%</b>
                <i aria-hidden="true"><i style={shareStyle(LOW_COLORS[3], t.low)} /></i>
                <small>{my ? `မြေ၏ ${t.low}% သည် ၅ မီတာအောက်။ အလယ်အလတ် အမြင့် ${t.height} မီတာ` : `of its land is within 5 m. Middle height ${t.height} m`}</small>
              </li>
            ))}
          </ol>
        )}
      </DetailSection>
      <DetailSection>
        <AqSectionLabel>{my ? 'မည်မျှ ယုံကြည်နိုင်သနည်း' : 'How far to trust this'}</AqSectionLabel>
        {data ? <p className="aq-fm-note">{my ? `၂၀၁၅ မှ ၂၀၁၇ အထိ ${data.check.days} ရက်၏ တရားဝင် မြစ်ရေမှတ်များဖြင့် စစ်ဆေးထားသည်။ အန္တရာယ်ရေမှတ် ကျော်သော ${data.check.over} ကြိမ်အနက် ${data.check.caught} ကြိမ်ကို သတိပေးနိုင်ခဲ့ပြီး မကျော်သော ${data.check.under} ကြိမ်အနက် ${data.check.false_alarms} ကြိမ်ကို မှားသတိပေးခဲ့သည်။ ကြိုတင်ခန့်မှန်းချက်ကို မစစ်ဆေးရသေးပါ။` : `Checked against official river readings on ${data.check.days} days from 2015 to 2017. It flagged ${data.check.caught} of ${data.check.over} readings over the danger level, and wrongly flagged ${data.check.false_alarms} of the other ${data.check.under}. This tests the flow on the day, not forecasts made in advance.`}</p> : null}
        <p className="aq-fm-note">{my ? 'ကွန်ပျူတာ ခန့်မှန်းချက် ဖြစ်သည်။ မြစ်ရေစီးဆင်းမှုကို ပြပြီး လယ်ထဲရှိ ရေအနက်ကို မပြပါ။ ဒီရေ၊ မုန်တိုင်းဒီရေ၊ ဒေသတွင်း မိုးရေနှင့် တာတမံများ မပါဝင်ပါ။ အမြင့်တွင် သစ်ပင်နှင့် အမိုးများ ပါဝင်ပြီး မီတာအနည်းငယ် လွဲနိုင်သည်။' : 'This is a computer estimate of river flow, not of water depth on a field. It leaves out tides, storm surge, local rain and embankments. Heights include trees and roofs and can be a few metres off.'}</p>
        <p className="aq-mm-badges"><a className="aq-link" href="https://www.moezala.gov.mm/" target="_blank" rel="noreferrer">{my ? 'တရားဝင် ရေကြီးသတိပေးချက်များ (မိုးဇလ)' : 'Follow the official flood warnings (DMH)'}</a></p>
      </DetailSection>
      <DetailSection>
        <AqSectionLabel>{my ? 'အချက်အလက် ရင်းမြစ်များ' : 'Where the figures come from'}</AqSectionLabel>
        <p className="aq-mm-badges"><AqBadge>{my ? 'ပုံစံ' : 'Model'}</AqBadge> <a className="aq-link" href="https://open-meteo.com/" target="_blank" rel="noreferrer">{my ? 'Copernicus GloFAS v4၊ Open-Meteo.com မှတစ်ဆင့်' : 'Copernicus GloFAS v4, via Open-Meteo.com'}</a></p>
        <p className="aq-mm-badges"><AqBadge>{my ? 'တရားဝင်' : 'Official'}</AqBadge> <a className="aq-link" href="https://www.moezala.gov.mm/en/forecast/2588" target="_blank" rel="noreferrer">{my ? 'မိုးဇလ မြစ်ရေစာတမ်း၊ ၂၀၁၅ သြဂုတ် ၇' : 'DMH river bulletin, 7 August 2015'}</a></p>
        <p className="aq-mm-badges"><AqBadge>{my ? 'ဂြိုဟ်တု' : 'Satellite'}</AqBadge> <a className="aq-link" href="https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM" target="_blank" rel="noreferrer">{my ? 'Copernicus DEM မြေအမြင့်' : 'Copernicus DEM heights'}</a></p>
        <p className="aq-mm-badges"><AqBadge>{my ? 'မြေပုံ' : 'Map'}</AqBadge> <a className="aq-link" href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">{my ? 'Natural Earth မြစ်ကြောင်းများ' : 'Natural Earth river paths'}</a></p>
      </DetailSection>
    </>
  );
};
