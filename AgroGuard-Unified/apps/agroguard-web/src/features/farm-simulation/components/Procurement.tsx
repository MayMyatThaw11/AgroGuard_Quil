import React, { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { ApiError } from '../lib/apiError.ts';
import { marketEnabled } from '../lib/farmmap/market.ts';
import { useLang } from '../lib/i18n.ts';
import { BuyerBoard, type BuyerPlace } from './farmmap/BuyerBoard.tsx';
import { BuyerMapShell } from './farmmap/BuyerMapShell.tsx';
import { LanguagePicker } from './field/LanguagePicker.tsx';
import { MyanmarLocationPicker, type BuyerOrderScale } from './MyanmarLocationPicker.tsx';
import { SignOutButton } from './SignOutButton.tsx';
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
    <main className="aq-proc aq-root max-w-xl mx-auto p-4">
      <header className="flex flex-wrap justify-between items-center gap-2">
        <LanguagePicker />
        <SignOutButton className="ops-btn" />
      </header>
      <h1 className="text-xl font-bold my-4">{my ? 'မြန်မာ ဝယ်ယူရေးဈေးကွက်' : 'Myanmar produce procurement'}</h1>
      {state === 'checking' && <p role="status">{my ? 'စစ်ဆေးနေသည်…' : 'Checking market access…'}</p>}
      {state === 'closed' && <p role="status">{my ? 'ဈေးကွက် ပိတ်ထားပါသည်။' : 'The market is disabled.'}</p>}
      {state === 'denied' && (
        <p role="alert">
          {my ? 'ဈေးကွက်အသုံးပြုခွင့် မရှိပါ။' : 'Procurement access was denied for this account.'}
        </p>
      )}
      {state === 'error' && (
        <div role="alert" className="grid gap-3">
          <p>{my ? 'ဈေးကွက်ဝန်ဆောင်မှုသို့ မချိတ်ဆက်နိုင်ပါ။' : 'Could not reach the market service.'}</p>
          <button type="button" className="ops-btn" onClick={() => setAttempt((n) => n + 1)}>
            {my ? 'ထပ်စမ်းပါ' : 'Retry market connection'}
          </button>
        </div>
      )}
      {state === 'open' && !place && (
        <>
          <div className="aq-proc-tabs" role="tablist" aria-label={my ? 'ဝယ်ယူမှု မီနူး' : 'Procurement sections'}>
            <button
              type="button"
              role="tab"
              className="aq-tab"
              aria-selected={mode === 'find'}
              onClick={() => setMode('find')}
            >
              {my ? 'ကုန်ပစ္စည်းရှာရန်' : 'Find supply'}
            </button>
            <button
              type="button"
              role="tab"
              className="aq-tab"
              aria-selected={mode === 'orders'}
              onClick={() => setMode('orders')}
            >
              {my ? 'ကျွန်ုပ်၏ မှာယူမှုများ' : 'My orders'}
            </button>
          </div>
          {mode === 'find' ? (
            <MyanmarLocationPicker
              showScale
              scale={scale}
              onScaleChange={setScale}
              onConfirm={(confirmed) => setPlace(confirmed)}
            />
          ) : (
            <BuyerBoard onDirections={showDirections} onRequestLocation={() => setMode('find')} />
          )}
        </>
      )}
      {place && (
        <>
          <div className="aq-proc-pinned">
            <span className="aq-proc-pinned-label">
              <MapPin size={16} aria-hidden="true" />
              <strong>{place.town}</strong>
            </span>
            <button
              type="button"
              className="ops-btn"
              onClick={() => {
                setPlace(undefined);
                setDirections('');
              }}
            >
              {my ? 'နေရာပြောင်းရန်' : 'Change location'}
            </button>
          </div>
          <BuyerMapShell place={place} onDirections={showDirections} />
          {directions && <p role="status">{directions}</p>}
        </>
      )}
    </main>
  );
}
