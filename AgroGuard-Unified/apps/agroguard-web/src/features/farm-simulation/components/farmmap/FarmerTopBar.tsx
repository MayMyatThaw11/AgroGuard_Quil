import React, { useEffect, useRef, useState } from 'react';
import { Handshake, Languages } from 'lucide-react';
import { loadCueCount } from '../../lib/farmmap/gatedMarket.ts';
import { marketAccess, type MarketAccess } from '../../lib/farmmap/marketAccess.ts';
import { LANGS, isLang, setLang, useLang, useT } from '../../lib/i18n.ts';
import { browserStorage } from '../../lib/paddySettingsBoot.ts';
import { AqButton } from '../aq/aqPrimitives.tsx';

function useCueCount(access: MarketAccess): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let live = true;
    setCount(0);
    void loadCueCount(access, browserStorage()).then((n) => live && setCount(n));
    return () => {
      live = false;
    };
  }, [access]);
  return count;
}

export const FarmerTopBar: React.FC<{ farmName: string | null; market: MarketAccess; onSell: () => void }> = ({ farmName, market, onSell }) => {
  const t = useT();
  const lang = useLang();
  const my = lang === 'my';
  const count = useCueCount(market);
  const before = useRef(0);
  const [ripple, setRipple] = useState(false);
  useEffect(() => {
    if (count > before.current) setRipple(true);
    before.current = count;
  }, [count]);

  return (
    <header className="aq-fm-top aq-fm-farmer-top">
      <h1 className="aq-fm-title-text">{farmName ?? t('farmMap.farmer.myFarm')}</h1>
      <div className="aq-fm-top-actions">
        <label className="aq-fm-viewas">
          <Languages size={15} aria-hidden="true" />
          <span className="aq-sr-only">{t('farmMap.farmer.language')}</span>
          <select className="aq-fm-select" value={lang} onChange={(e) => isLang(e.target.value) && setLang(e.target.value)}>
            {LANGS.map((l) => <option key={l.id} value={l.id} lang={l.id}>{l.name}</option>)}
          </select>
        </label>
        {market === 'off' ? <span className="aq-fm-note" role="status" data-market-access="off">{my ? 'ဈေးကွက် ပိတ်ထားသည်' : 'Market is off'}</span> : null}
        {market === 'checking' ? <span className="aq-fm-note" role="status" data-market-access="checking">{my ? 'ဈေးကွက် စစ်ဆေးနေသည်…' : 'Checking market…'}</span> : null}
        {market === 'unavailable' ? (
          <AqButton variant="secondary" large data-market-access="unavailable" onClick={() => void marketAccess.refresh()}>
            {my ? 'ဈေးကွက် မရနိုင်ပါ · ထပ်စမ်းပါ' : 'Market unavailable · Retry'}
          </AqButton>
        ) : null}
        {market === 'on' ? <AqButton variant="primary" large onClick={onSell}>
          <Handshake size={16} aria-hidden="true" />
          {t('farmMap.farmer.sell')}
          {count ? <span className={`aq-fm-farmer-badge${ripple ? ' is-ripple' : ''}`} onAnimationEnd={() => setRipple(false)}>{count}</span> : null}
        </AqButton> : null}
      </div>
    </header>
  );
};
