import React from 'react';
import { RefreshCw } from 'lucide-react';
import { marketAccess, type MarketAccess } from '../../lib/farmmap/marketAccess.ts';
import { useLang } from '../../lib/i18n.ts';
import { AqButton } from '../aq/aqPrimitives.tsx';

const TEXT = {
  checking: ['Checking whether the market is open…', 'ဈေးကွက် ဖွင့်ထားသလား စစ်ဆေးနေသည်…'],
  off: [
    'The market is turned off for this service. Maps and directions still work.',
    'ဤဝန်ဆောင်မှုတွင် ဈေးကွက် ပိတ်ထားသည်။ မြေပုံနှင့် လမ်းညွှန်ကို သုံးနိုင်ပါသည်။',
  ],
  unavailable: [
    'We could not check the market. Nothing was sent. Maps and directions still work.',
    'ဈေးကွက်ကို မစစ်ဆေးနိုင်ပါ။ မည်သည့်အရာမျှ မပို့ရသေးပါ။ မြေပုံနှင့် လမ်းညွှန်ကို သုံးနိုင်ပါသည်။',
  ],
} as const;

export const MarketAccessNote: React.FC<{ access: MarketAccess }> = ({ access }) => {
  const my = useLang() === 'my';
  if (access === 'on') return null;
  return (
    <div data-market-access={access}>
      <p className="aq-fm-note" role={access === 'unavailable' ? 'alert' : 'status'}>{TEXT[access][my ? 1 : 0]}</p>
      {access === 'unavailable' ? (
        <AqButton variant="secondary" large onClick={() => void marketAccess.refresh()}>
          <RefreshCw size={14} aria-hidden="true" />{my ? 'ထပ်စမ်းပါ' : 'Check again'}
        </AqButton>
      ) : null}
    </div>
  );
};
