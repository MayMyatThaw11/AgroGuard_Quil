import React from 'react';
import { useLang } from '../lib/i18n.ts';
import type { FarmList } from '../lib/useFarmList.ts';

export const ViewFailed: React.FC<{ list: FarmList; onOpenFarm?: (farmId: string) => void }> = ({ list, onOpenFarm }) => {
  const my = useLang() === 'my';
  return (
    <section className="wb-page" data-view-failed>
      <div className="wb-content">
        <h1>{my ? 'ဤမြင်ကွင်းကို မဖွင့်နိုင်ပါ' : 'This view could not open'}</h1>
        <p role="alert">
          {my
            ? 'ချိတ်ဆက်မှု ပြတ်သွားခြင်း ဖြစ်နိုင်သည်။ အောက်ပါ လယ်ယာစာရင်းကို သုံးနိုင်ပါသည်။'
            : 'The connection may have dropped while it was loading. You can still use the farm list below.'}
        </p>
        <button type="button" className="wb-button min-h-11" onClick={() => window.location.reload()}>
          {my ? 'စာမျက်နှာ ပြန်ဖွင့်ရန်' : 'Reload the page'}
        </button>
        {onOpenFarm && (
          <>
            <h2>{my ? 'လယ်ယာများ' : 'Farms'}</h2>
            {list.status === 'loading' && <p role="status">{my ? 'လယ်ယာများ ဖွင့်နေသည်…' : 'Loading farms…'}</p>}
            {list.status === 'error' && (
              <p role="alert">
                {my ? 'လယ်ယာစာရင်း မရနိုင်ပါ။' : 'The farm list is unavailable.'}{' '}
                <button type="button" className="wb-button min-h-11" onClick={list.reload}>{my ? 'ထပ်စမ်းပါ' : 'Try again'}</button>
              </p>
            )}
            {list.status === 'ready' && !list.farms.length && <p>{my ? 'ဤအကောင့်တွင် လယ်ယာ မရှိသေးပါ။' : 'No farms on this account yet.'}</p>}
            <ul>
              {list.farms.map((farm) => (
                <li key={farm.farm_id}>
                  <button type="button" className="wb-button min-h-11" onClick={() => onOpenFarm(farm.farm_id)}>
                    {farm.name ? `${farm.name} (${farm.farm_id})` : farm.farm_id}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
};
