import React, { useState } from 'react';
import { activeLocale, shortDate, useLang, useT, type Key } from '../../lib/i18n.ts';
import type { Listing } from '../../lib/farmmap/market.ts';
import { AqButton } from '../aq/aqPrimitives.tsx';
import { CropShot } from './CropTiles.tsx';
import { DetailSection } from './detailParts.tsx';
import { setConsent } from './tradeApi.ts';
import { breakEven, leftKg, netResult, type SaleOption } from './tradeMath.ts';
import { MoreRows } from './uxParts.tsx';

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
const day = (iso: string) => shortDate(new Date(iso.length === 10 ? `${iso}T00:00:00` : iso));
const optionOf = (d: Draft): SaleOption => ({ acceptedKg: number(d.kg), price: number(d.price), costs: { transport: number(d.transport), other: number(d.other) } });

export const FallbackOptions: React.FC = () => {
  const my = useLang() === 'my';
  const [cost, setCost] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const spent = number(cost);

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
    </DetailSection>
  );
};

export const SavedHarvests: React.FC<{ lots: Listing[]; onChanged: () => void }> = ({ lots, onChanged }) => {
  const t = useT();
  const my = useLang() === 'my';
  const [asking, setAsking] = useState('');
  const [radius, setRadius] = useState<number>(RADII[1]);
  const [agreed, setAgreed] = useState(false);
  const [state, setState] = useState<{ busy: boolean; text: string; error: boolean }>({ busy: false, text: '', error: false });
  const today = new Date().toISOString().slice(0, 10);

  const share = async (id: string, next: boolean) => {
    setState({ busy: true, text: '', error: false });
    try {
      await setConsent(id, next ? { share: true, radius_km: radius, days: DAYS } : { share: false });
      setState({ busy: false, error: false, text: next ? (my ? 'ဝယ်သူများ မြင်နိုင်ပါပြီ။' : 'Buyers can see it now.') : (my ? 'ဝယ်သူများကို မပြတော့ပါ။' : 'No longer shown to buyers.') });
      setAsking('');
      setAgreed(false);
      onChanged();
    } catch (e) {
      setState({ busy: false, error: true, text: t('farmMap.market.error', { error: e instanceof Error ? e.message : String(e) }) });
    }
  };
  const seenBy = (lot: Listing) => {
    if (!lot.shared) return my ? 'ဝယ်သူများ မမြင်ရပါ' : 'Hidden from buyers';
    if (!lot.consent) return my ? 'ဝယ်သူများ မြင်နိုင်သည်' : 'Buyers can see it';
    const until = day(lot.consent.expires_at);
    const km = lot.consent.radius_km;
    if (my) return `${km ? `${km} km အတွင်းမှ ရှာသော ` : ''}ဝယ်သူများ ${until} အထိ မြင်နိုင်သည်`;
    return `Buyers${km ? ` searching within ${km} km` : ''} can see it until ${until}`;
  };

  if (!lots.length) return null;
  return (
    <DetailSection>
      <p className="aq-fm-mk-subhead">{my ? 'သင် သိမ်းထားသော သီးနှံ' : 'Your saved harvest'}</p>
      <MoreRows rows={lots}>{(rows) => rows.map((lot) => {
        const name = `${t(`farmMap.produce.${lot.produce}` as Key)}, ${leftKg(lot).toLocaleString(activeLocale())} kg`;
        const early = lot.ready_on > today;
        return (
          <div key={lot.id} className="aq-fm-group" data-lot={lot.id}>
            <div className="aq-lot">
              <CropShot crop={lot.produce} size={64} />
              <div>
                <p><strong>{name}</strong></p>
                <p className="aq-fm-mk-quiet">{lot.town}, {my ? `${day(lot.ready_on)} တွင် အဆင်သင့်` : `ready ${day(lot.ready_on)}`}</p>
                <p className="aq-lot-seen" data-shared={lot.shared}>{seenBy(lot)}</p>
              </div>
            </div>
            {asking === lot.id ? (
              <>
                <label className="aq-fm-pr-field"><span>{my ? 'အကွာအဝေး' : 'How far'}</span>
                  <select className="aq-fm-select" value={radius} onChange={(e) => { setRadius(Number(e.target.value)); setAgreed(false); }}>{RADII.map((km) => <option key={km} value={km}>{km} km</option>)}</select>
                </label>
                <label className="aq-fm-ss-check"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> {my ? `သီးနှံ၊ ပမာဏ၊ မြို့နှင့် ဈေးကို ဝယ်သူများ ${DAYS} ရက် မြင်ရန် သဘောတူသည်` : `I agree that buyers can see the crop, kg, town and price for ${DAYS} days`}</label>
                <p className="aq-fm-mk-quiet">{my ? 'ဝယ်သူ ရေးထည့်သော နေရာကို သုံးသည်။ နေရာမှန် မမှန် စစ်မထားပါ။' : 'Distance uses the place a buyer enters. We do not check that it is true.'}</p>
              </>
            ) : null}
            {!lot.shared && early ? <p className="aq-fm-mk-quiet">{my ? 'ရိတ်ပြီးမှ ဝယ်သူများကို ပြနိုင်သည်။' : 'You can show it to buyers once it is harvested.'}</p> : null}
            <div className="aq-fm-mk-offer-actions">
              {lot.shared ? <AqButton variant="ghost" disabled={state.busy} aria-label={my ? `မပြတော့ရန် ${name}` : `Stop showing ${name}`} onClick={() => void share(lot.id, false)}>{my ? 'မပြတော့ရန်' : 'Stop showing'}</AqButton> : null}
              {!lot.shared && !early && asking !== lot.id ? <AqButton onClick={() => { setAsking(lot.id); setAgreed(false); }}>{my ? 'ဝယ်သူများကို ပြရန်…' : 'Show to buyers…'}</AqButton> : null}
              {asking === lot.id ? (
                <>
                  <AqButton variant="primary" disabled={!agreed || state.busy} onClick={() => void share(lot.id, true)}>{my ? 'ဝယ်သူများကို ပြရန်' : 'Show to buyers'}</AqButton>
                  <AqButton variant="ghost" onClick={() => setAsking('')}>{my ? 'မလုပ်တော့ပါ' : 'Cancel'}</AqButton>
                </>
              ) : null}
            </div>
          </div>
        );
      })}</MoreRows>
      {state.text ? <p className={state.error ? 'aq-fm-mk-error' : 'aq-fm-mk-flash'} role={state.error ? 'alert' : 'status'}>{state.text}</p> : null}
    </DetailSection>
  );
};
