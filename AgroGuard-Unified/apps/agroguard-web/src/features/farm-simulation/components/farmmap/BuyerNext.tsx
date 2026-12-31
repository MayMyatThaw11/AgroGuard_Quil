import React, { useCallback, useEffect, useState } from 'react';
import { myPreorders, type MyPreorder } from '../../lib/farmmap/market.ts';
import { activeLocale, useLang } from '../../lib/i18n.ts';
import { AqButton } from '../aq/aqPrimitives.tsx';
import { turnText } from './SaleCard.tsx';
import { orderTurn } from './tradeMath.ts';

export const BuyerNext: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const my = useLang() === 'my';
  const [orders, setOrders] = useState<MyPreorder[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    let live = true;
    setFailed(false);
    myPreorders().then((rows) => live && setOrders(rows), () => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  useEffect(load, [load]);
  if (failed) {
    return (
      <section className="aq-next" data-next="unknown">
        <div>
          <h2>{my ? 'သင့်မှာယူမှုများကို မဖွင့်နိုင်ပါ' : 'Your orders did not load'}</h2>
          <p>{my ? 'သင့်အလှည့် ရှိမရှိ မသိရသေးပါ။ အင်တာနက်ကို စစ်ပြီး ထပ်စမ်းပါ။' : 'We cannot tell if something waits for you. Check the internet and try again.'}</p>
        </div>
        <AqButton onClick={load}>{my ? 'ထပ်စမ်းပါ' : 'Try again'}</AqButton>
      </section>
    );
  }
  if (!orders?.length) return null;
  const mine = orders.map((order) => orderTurn(order.sales ?? [])).filter((turn) => turn?.who === 'buyer');
  const first = mine[0];
  const n = mine.length.toLocaleString(activeLocale());
  return (
    <section className="aq-next" data-next={first ? 'turn' : 'nothing'} aria-label={my ? 'နောက်လုပ်ရန်' : 'What to do next'}>
      <div>
        <h2>{first ? (my ? `သင့်အလှည့် ${n} ခု ရှိသည်` : mine.length === 1 ? 'It is your turn on 1 order' : `It is your turn on ${n} orders`) : my ? 'ယခု လုပ်ရန် မရှိပါ' : 'Nothing waits for you now'}</h2>
        <p>{first ? turnText(first, 'buyer', my) : my ? 'လယ်သမားများထံမှ အဖြေရလျှင် ဤနေရာတွင် ပြမည်။' : 'When a farmer answers, it shows here.'}</p>
      </div>
      {first ? <AqButton variant="primary" large onClick={onOpen}>{my ? 'မှာယူမှုများ ဖွင့်ရန်' : 'Open my orders'}</AqButton> : null}
    </section>
  );
};
