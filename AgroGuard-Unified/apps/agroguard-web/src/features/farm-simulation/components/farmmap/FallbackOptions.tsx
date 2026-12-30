import React, { useState } from 'react';
import { activeLocale, useLang, useT, type Key } from '../../lib/i18n.ts';
import type { Listing } from '../../lib/farmmap/market.ts';
import { AqButton } from '../aq/aqPrimitives.tsx';
import { DetailSection } from './detailParts.tsx';
import { setConsent } from './tradeApi.ts';
import { breakEven, netResult, type SaleOption } from './tradeMath.ts';

type Draft = { kg: string; price: string; transport: string; other: string };
const OPTIONS = [
  { id: 'near', en: 'Nearby buyer', my: 'အနီးရှိ ဝယ်သူ' },
  { id: 'far', en: 'Distant buyer, own truck', my: 'အဝေးဝယ်သူ၊ ကိုယ်ပိုင်ကား' },
  { id: 'shared', en: 'Distant buyer, shared truck', my: 'အဝေးဝယ်သူ၊ ကားမျှသုံး' },
  { id: 'wait', en: 'Store and wait', my: 'သိုလှောင်ပြီး စောင့်' },
] as const;
const RADII = [25, 50, 150] as const;
const DAYS = 14;
const EMPTY: Draft = { kg: '', price: '', transport: '', other: '' };
const FIELDS: { key: keyof Draft; en: string; my: string }[] = [
  { key: 'kg', en: 'Kg they will accept', my: 'လက်ခံမည့် kg' },
  { key: 'price', en: 'MMK per kg', my: 'တစ် kg ကျပ်' },
  { key: 'transport', en: 'Transport cost', my: 'သယ်ယူခ' },
  { key: 'other', en: 'Other selling costs', my: 'အခြား ရောင်းချစရိတ်' },
];
const MISSING: Record<string, [string, string]> = {
  acceptedKg: ['accepted kg', 'လက်ခံမည့် kg'],
  price: ['price', 'ဈေး'],
  transport: ['transport cost', 'သယ်ယူခ'],
  other: ['other costs', 'အခြားစရိတ်'],
};
const number = (raw: string) => (raw === '' ? null : Number(raw));
const money = (n: number) => `${n.toLocaleString(activeLocale())} MMK`;
const optionOf = (d: Draft): SaleOption => ({ acceptedKg: number(d.kg), price: number(d.price), costs: { transport: number(d.transport), other: number(d.other) } });

export const FallbackOptions: React.FC<{ listingId: string | null; shown: Listing[]; onShared: () => void }> = ({ listingId, shown, onShared }) => {
  const t = useT();
  const my = useLang() === 'my';
  const [cost, setCost] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [radius, setRadius] = useState<number>(RADII[1]);
  const [agreed, setAgreed] = useState(false);
  const [state, setState] = useState<{ busy: boolean; text: string; error: boolean }>({ busy: false, text: '', error: false });
  const spent = number(cost);

  const share = async (id: string, next: boolean) => {
    setState({ busy: true, text: '', error: false });
    try {
      await setConsent(id, next ? { share: true, radius_km: radius, days: DAYS } : { share: false });
      setState({ busy: false, error: false, text: next ? (my ? `${radius} km အတွင်းမှ ရှာသော ဝယ်သူများကို ${DAYS} ရက် ပြပါမည်။` : `Shown for ${DAYS} days to buyers who search from within ${radius} km.`) : (my ? 'ဝယ်သူများကို မပြတော့ပါ။' : 'No longer shown to buyers.') });
      setAgreed(false);
      onShared();
    } catch (e) {
      setState({ busy: false, error: true, text: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <DetailSection>
      <details className="aq-fm-group">
        <summary>{my ? 'အခြားရောင်းရန်နည်းများ နှိုင်းယှဉ်ရန်' : 'Compare other ways to sell'}</summary>
        <p className="aq-fm-mk-quiet">{my ? 'သင်သိသော ဂဏန်းများသာ ထည့်ပါ။ မသိလျှင် ကွက်လပ်ထားပါ။ ဘာမှ အလိုအလျောက် မရောင်းပါ။' : 'Enter only what you know and leave the rest blank. Nothing is sold or shown automatically.'}</p>
        <label className="aq-fm-pr-field"><span>{my ? 'ကုန်ကျပြီး စိုက်စရိတ် (ကျပ်)' : 'Growing cost already spent (MMK)'}</span><input className="aq-fm-input" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, ''))} /></label>
        {OPTIONS.map((o) => {
          const draft = drafts[o.id] ?? EMPTY;
          const option = optionOf(draft);
          const net = netResult(option, spent);
          const even = breakEven(option, spent);
          return (
            <fieldset key={o.id} className="aq-fm-group">
              <legend className="aq-fm-mk-subhead">{my ? o.my : o.en}</legend>
              <div className="aq-fm-mk-fields">
                {FIELDS.map((f) => (
                  <label key={f.key}><span>{my ? f.my : f.en}</span><input className="aq-fm-input" inputMode="numeric" value={draft[f.key]} onChange={(e) => setDrafts({ ...drafts, [o.id]: { ...draft, [f.key]: e.target.value.replace(/\D/g, '') } })} /></label>
                ))}
              </div>
              <div aria-live="polite">
                {net.cash !== null ? <p><strong>{my ? 'ရောင်းပြီး လက်ကျန်' : 'Cash after selling costs'}: {money(net.cash)}</strong></p> : null}
                {net.result !== null ? <p>{net.result < 0 ? (my ? 'အရှုံး' : 'Loss after growing cost') : (my ? 'အမြတ်' : 'Gain after growing cost')}: {money(Math.abs(net.result))}</p> : null}
                {even !== null ? <p className="aq-fm-mk-quiet">{my ? 'အရင်းကျေဈေး' : 'Break-even price'}: {money(even)} / kg</p> : null}
                {net.missing.length && net.missing.length < 4 ? <p className="aq-fm-mk-quiet">{my ? 'မသိသေးသည်' : 'Not known yet'}: {net.missing.map((m) => MISSING[m][my ? 1 : 0]).join(', ')}{net.subtotal !== null ? ` · ${my ? 'သိသမျှ' : 'known so far'} ${money(net.subtotal)}` : ''}</p> : null}
              </div>
            </fieldset>
          );
        })}
      </details>
      {listingId ? (
        <details className="aq-fm-group">
          <summary>{my ? 'ဝယ်သူပိုမိုရှာရန် ခွင့်ပြုချက်' : 'Let more buyers see this lot'}</summary>
          <label className="aq-fm-pr-field"><span>{my ? 'အကွာအဝေး' : 'How far'}</span>
            <select className="aq-fm-select" value={radius} onChange={(e) => { setRadius(Number(e.target.value)); setAgreed(false); }}>{RADII.map((km) => <option key={km} value={km}>{km} km</option>)}</select>
          </label>
          <label className="aq-fm-ss-check"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> {my ? 'သီးနှံ၊ ပမာဏ၊ မြို့နှင့် ဈေးကို ဝယ်သူများ မြင်ရန် သဘောတူသည်' : 'I agree that buyers can see the crop, kg, town and price'}</label>
          <p className="aq-fm-mk-quiet">{my ? 'ဝယ်သူ ရေးထည့်သော နေရာကို သုံးသည်။ နေရာမှန် မမှန် စစ်မထားပါ။' : 'Distance uses the place a buyer enters. We do not check that it is true.'}</p>
          <div className="aq-fm-mk-offer-actions">
            <AqButton disabled={!agreed || state.busy} onClick={() => void share(listingId, true)}>{my ? 'ဝယ်သူများကို ပြရန်' : 'Show to buyers'}</AqButton>
          </div>
        </details>
      ) : null}
      {shown.length ? (
        <>
          <p className="aq-fm-mk-subhead">{my ? 'ဝယ်သူများ ယခု မြင်နိုင်သော ကုန်သည်များ' : 'Lots buyers can see now'}</p>
          {shown.map((lot) => {
            const name = `${t(`farmMap.produce.${lot.produce}` as Key)}, ${lot.qty_kg.toLocaleString(activeLocale())} kg, ${lot.town}`;
            return (
              <div key={lot.id} className="aq-fm-mk-offer-actions">
                <span>{name}</span>
                <AqButton variant="ghost" disabled={state.busy} aria-label={my ? `မပြတော့ရန် ${name}` : `Stop showing ${name}`} onClick={() => void share(lot.id, false)}>{my ? 'မပြတော့ရန်' : 'Stop showing'}</AqButton>
              </div>
            );
          })}
        </>
      ) : null}
      {state.text ? <p className={state.error ? 'aq-fm-mk-error' : 'aq-fm-mk-flash'} role={state.error ? 'alert' : 'status'}>{state.text}</p> : null}
    </DetailSection>
  );
};
