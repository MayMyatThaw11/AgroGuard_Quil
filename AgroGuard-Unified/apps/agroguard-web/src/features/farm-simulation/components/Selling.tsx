import React, { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../lib/apiError.ts';
import { marketEnabled } from '../lib/farmmap/market.ts';
import { myProducers, type Producer } from '../lib/farmmap/producers.ts';
import { useLang } from '../lib/i18n.ts';
import { signOut } from '../lib/session.ts';
import { LanguagePicker } from './field/LanguagePicker.tsx';
import { MarketPanel } from './farmmap/MarketPanel.tsx';
import { Skyline } from './yangon/DeltaScene.tsx';
import './Procurement.css';

type State = 'checking' | 'closed' | 'denied' | 'error' | Producer;

export default function Selling() {
  const my = useLang() === 'my';
  const [state, setState] = useState<State>('checking');
  const [leaving, setLeaving] = useState(false);
  const [directions, setDirections] = useState('');

  const load = useCallback(() => {
    setState('checking');
    Promise.all([marketEnabled(), myProducers()]).then(
      ([{ enabled }, rows]) => setState(enabled ? (rows[0] ?? 'denied') : 'closed'),
      (err: unknown) => setState(err instanceof ApiError && [401, 403].includes(err.status) ? 'denied' : 'error')
    );
  }, []);
  useEffect(load, [load]);

  return (
    <main className="aq-proc aq-root" data-role="farmer">
      <header className="aq-sky-host">
        <Skyline />
        <LanguagePicker />
        <button type="button" className="ops-btn" aria-expanded={leaving} onClick={() => setLeaving(!leaving)}>
          {my ? 'ထွက်ရန်' : 'Sign out'}
        </button>
        <h1>{my ? 'သင့်သီးနှံ ရောင်းရန်' : 'Sell your harvest'}</h1>
      </header>
      <div className="aq-proc-sheet">
      {leaving && (
        <section className="my-4 grid gap-3" role="alert">
          <p>
            {my
              ? 'ထွက်လိုက်လျှင် ဤဖုန်းမှ ရောင်းချခွင့် ပျက်သွားမည်။ လယ်သမားကတ်ကို တစ်ကြိမ်သာ သုံးနိုင်သဖြင့် ပြန်ဝင်ရန် သမဝါယမထံ အကူအညီတောင်းရမည်။'
              : 'This phone will lose its selling access. A farmer card works only once, so you will need help from your cooperative to get back in.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="ops-btn is-primary" onClick={() => setLeaving(false)}>
              {my ? 'ဆက်နေမည်' : 'Stay signed in'}
            </button>
            <button
              type="button"
              className="ops-btn"
              onClick={() => {
                signOut();
                window.location.reload();
              }}
            >
              {my ? 'ဤဖုန်းမှ ဖယ်ရှားမည်' : 'Remove from this phone'}
            </button>
          </div>
        </section>
      )}
      {state === 'checking' && <p role="status">{my ? 'စစ်ဆေးနေသည်…' : 'Checking market access…'}</p>}
      {state === 'closed' && <p role="status">{my ? 'ဈေးကွက် ပိတ်ထားသဖြင့် ယခု ရောင်း၍ မရသေးပါ။ မည်သည့်အချိန် ဖွင့်မည်ကို သင့်အကောင့် ပေးသူထံ မေးပါ။' : 'The market is switched off, so you cannot sell right now. Ask the person who gave you this account when it opens.'}</p>}
      {(state === 'denied' || state === 'error') && (
        <div role="alert" className="grid gap-3">
          <p>
            {state === 'denied'
              ? my
                ? 'ဤဖုန်းတွင် ရောင်းချခွင့် မရှိပါ။ သမဝါယမကို မေးပါ။'
                : 'This phone has no farm to sell for. Ask your cooperative.'
              : my
                ? 'ဈေးကွက်ကို မဖွင့်နိုင်ပါ။ အင်တာနက်ကို စစ်ပြီး ထပ်စမ်းပါ။'
                : 'The market did not load. Check the internet and try again.'}
          </p>
          <button type="button" className="ops-btn" onClick={load}>
            {my ? 'ထပ်စမ်းပါ' : 'Try again'}
          </button>
        </div>
      )}
      {typeof state === 'object' && (
        <>
          <MarketPanel
            farm={{
              name: state.name,
              town: state.township?.trim() ?? '',
              lat: state.lat,
              lon: state.lon,
              produce: [...new Set(state.crops.map((c) => c.produce))],
            }}
            onDirections={(from, to) =>
              setDirections([from, to].map((stop) => `${stop.label} (${stop.lat}, ${stop.lon})`).join(' → '))
            }
          />
          {directions && <p role="status">{directions}</p>}
        </>
      )}
      </div>
    </main>
  );
}
