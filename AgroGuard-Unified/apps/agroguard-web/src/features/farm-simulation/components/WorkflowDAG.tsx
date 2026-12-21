import { useLang } from '../lib/i18n';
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
  const my = useLang() === 'my';
  const t = (en: string, mm: string) => my ? mm : en;
  const [snapshot, setSnapshot] = useState<string>();
  const key = JSON.stringify([activePreset.id, reference, gate, valve, wind, drone]);
  const reviewed = snapshot === key;
  const blocked = !Number.isFinite(wind) || wind > WIND_CEILING_MS;
  const steps = [
    [t('Reference wind', 'နမူနာလေတိုက်နှုန်း'), Number.isFinite(wind) ? wind.toFixed(1) + ' m/s' : t('Unavailable', 'မရရှိပါ'), reference + t(' · Example reading', ' · နမူနာဖတ်ချက်')],
    [t('Water path', 'ရေလမ်းကြောင်း'), valve && gate > 0 ? t('Path open', 'ပွင့်နေသည်') : t('Path closed', 'ပိတ်နေသည်'),
      t('Sluice gate at ', 'ရေတံခါး ') + gate + t(' cm with the irrigation valve ', ' cm · ရေသွင်းအဆို့ရှင် ') + (valve ? t('open.', 'ပွင့်နေသည်။') : t('closed.', 'ပိတ်နေသည်။'))],
    [t('Drone preview', 'ဒရုန်းအခြေအနေ'), blocked ? t('Held', 'ရပ်ထားသည်') : drone ? t('Enabled', 'ဖွင့်ထားသည်') : t('Off', 'ပိတ်ထားသည်'),
      t('Example wind limit of ', 'နမူနာလေတိုက်နှုန်း ကန့်သတ်ချက် ') + WIND_CEILING_MS + t(' m/s. This check alone cannot establish flight safety.', ' m/s။ ဤစစ်ဆေးချက်တစ်ခုတည်းဖြင့် လေယာဉ်ပျံသန်းမှု ဘေးကင်းကြောင်း မသိနိုင်ပါ။')],
    [t('Simulation output', 'သရုပ်ပြရလဒ်'), t('Preview only', 'အကြိုကြည့်ရန်သာ'), t('No water volume, field coverage or device action is inferred.', 'ရေပမာဏ၊ ဧရိယာနှင့် စက်လည်ပတ်မှုကို မတွက်ထားပါ။')],
  ];
  return (
    <section key={String(calendar)} className="wb-page">
      <div className="wb-content">
        {fieldLabel && <strong>{fieldLabel} · {t('Scenario day', 'သရုပ်ပြရက်')} {currentDay}</strong>}
        {calendar ? <SeasonCalendar currentDay={currentDay} onSelectDay={onSelectDay} presetCountry={activePreset.country} /> : <>
          <small>{t('Preset', 'နမူနာ')} · {activePreset.country} · {t('Simulation only', 'သရုပ်ပြသာ')}</small>
          <h1>{t('Equipment preview', 'စက်ပစ္စည်း အကြိုကြည့်ရန်')}</h1>
          <p>{t('Adjust the virtual controls, then check how the settings affect the water path and drone state.', 'ထိန်းချုပ်မှုများ ပြင်ဆင်ပြီး ရေလမ်းကြောင်းနှင့် ဒရုန်းအခြေအနေကို စစ်ပါ။')}</p>
          <div className="wb-actions">
            <button className="wb-primary" onClick={() => setSnapshot(key)} disabled={reviewed}>
              {reviewed ? t('Preview updated', 'ပြင်ဆင်ပြီး') : t('Run preview', 'အကြိုကြည့်ရန်')}
            </button>
            <button className="wb-button wb-mobile" onClick={onToggleControls}>{t('Adjust controls', 'ပြင်ဆင်ရန်')}</button>
          </div>
          <ol className="wb-steps" aria-label={t('Pipeline steps', 'အဆင့်များ')} aria-live="polite">
            {steps.map(([title, result, detail], index) => (
              <li key={title}>
                <b>{index + 1}</b>
                <div><h2>{title}</h2><p>{detail}</p></div>
                <strong>{index === 0 || reviewed ? result : t('Pending', 'စောင့်နေသည်')}</strong>
              </li>
            ))}
          </ol>
        </>}
      </div>
    </section>
  );
}
