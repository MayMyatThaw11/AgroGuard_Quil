import React, { useEffect, useState } from 'react';
import { MapPin, ReceiptText, Search } from 'lucide-react';
import { ApiError } from '../lib/apiError.ts';
import { marketEnabled } from '../lib/farmmap/market.ts';
import { useLang } from '../lib/i18n.ts';
import { BuyerBoard, type BuyerPlace } from './farmmap/BuyerBoard.tsx';
import { BuyerNext } from './farmmap/BuyerNext.tsx';
import { SupplySearch } from './farmmap/SupplySearch.tsx';
import { LanguagePicker } from './field/LanguagePicker.tsx';
import { MyanmarLocationPicker, type BuyerOrderScale } from './MyanmarLocationPicker.tsx';
import { RoleTabs } from './RoleTabs.tsx';
import { SignOutButton } from './SignOutButton.tsx';
import { Skyline } from './yangon/DeltaScene.tsx';
import './Procurement.css';

export default function Procurement() {
  const my = useLang() === 'my';
  const [state, setState] = useState<'checking' | 'open' | 'closed' | 'denied' | 'error'>('checking');
  const [mode, setMode] = useState<'find' | 'orders'>('find');
  const [scale, setScale] = useState<BuyerOrderScale>('bulk');
  const [place, setPlace] = useState<BuyerPlace>();
  const [directions, setDirections] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState('checking');
    marketEnabled()
      .then(({ enabled }) => {
        if (active) setState(enabled ? 'open' : 'closed');
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) setState('denied');
        else setState('error');
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const showDirections = (
    from: { label: string; lat: number; lon: number },
    to: { label: string; lat: number; lon: number }
  ) => setDirections([from, to].map((stop) => stop.label + ' (' + stop.lat + ', ' + stop.lon + ')').join(' → '));

  return (
    <main className="aq-proc aq-root" data-role="buyer">
      <header className="aq-sky-host">
        <Skyline />
        <LanguagePicker />
        <SignOutButton className="ops-btn" />
        <h1>{my ? 'မြန်မာ ဝယ်ယူရေးဈေးကွက်' : 'Buy from Myanmar farms'}</h1>
        {place && (
          <div className="aq-proc-pinned">
            <span className="aq-proc-pinned-label">
              <MapPin size={18} aria-hidden="true" />
              <span>
                {my ? 'ပို့ဆောင်ရမည့်နေရာ' : 'Deliver to'} <strong>{place.town}</strong>
              </span>
            </span>
            <button
              type="button"
              className="ops-btn"
              onClick={() => {
                setPlace(undefined);
                setDirections('');
                setMode('find');
              }}
            >
              {my ? 'နေရာပြောင်းရန်' : 'Change location'}
            </button>
          </div>
        )}
      </header>
      {state === 'open' && (
        <RoleTabs
          label={my ? 'ဝယ်ယူမှု မီနူး' : 'Procurement sections'}
          value={mode}
          onChange={setMode}
          items={[
            { value: 'find', label: my ? 'ကုန်ပစ္စည်းရှာရန်' : 'Find supply', icon: Search },
            { value: 'orders', label: my ? 'ကျွန်ုပ်၏ မှာယူမှုများ' : 'My orders', icon: ReceiptText },
          ]}
        />
      )}
      <div className="aq-proc-sheet">
      {state === 'checking' && <p role="status">{my ? 'စစ်ဆေးနေသည်…' : 'Checking market access…'}</p>}
      {state === 'closed' && <p role="status">{my ? 'ဈေးကွက် ပိတ်ထားသဖြင့် ယခု ဝယ်၍ မရသေးပါ။ မည်သည့်အချိန် ဖွင့်မည်ကို သင့်အကောင့် ပေးသူထံ မေးပါ။' : 'The market is switched off, so you cannot buy right now. Ask the person who gave you this account when it opens.'}</p>}
      {state === 'denied' && (
        <p role="alert">
          {my ? 'ဤအကောင့်ဖြင့် ဝယ်၍ မရပါ။ သင့်အကောင့် ပေးသူထံ မေးပါ။' : 'This account cannot buy here. Ask the person who gave you this account.'}
        </p>
      )}
      {state === 'error' && (
        <div role="alert" className="grid gap-3">
          <p>{my ? 'ဈေးကွက်ကို မဖွင့်နိုင်ပါ။ အင်တာနက်ကို စစ်ပြီး ထပ်စမ်းပါ။' : 'The market did not load. Check the internet and try again.'}</p>
          <button type="button" className="ops-btn" onClick={() => setAttempt((n) => n + 1)}>
            {my ? 'ထပ်စမ်းပါ' : 'Try again'}
          </button>
        </div>
      )}
      {state === 'open' && (
        <div className="aq-fm-mk" data-ui-panel="buyer-shell">
          {mode === 'orders' ? (
            <BuyerBoard place={place} onDirections={showDirections} onRequestLocation={() => setMode('find')} />
          ) : place ? (
            <SupplySearch place={place} onOrders={() => setMode('orders')} />
          ) : (
            <>
            <BuyerNext onOpen={() => setMode('orders')} />
            <h2 className="aq-proc-title">{my ? 'ဘယ်ကို ပို့ပေးရမလဲ' : 'Where should farms deliver?'}</h2>
            <MyanmarLocationPicker showScale scale={scale} onScaleChange={setScale} onConfirm={(confirmed) => setPlace(confirmed)} />
            </>
          )}
          {directions && <p role="status">{directions}</p>}
        </div>
      )}
      </div>
    </main>
  );
}
