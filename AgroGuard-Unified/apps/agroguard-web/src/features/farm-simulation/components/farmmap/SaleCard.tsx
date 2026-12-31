import React from 'react';
import { CircleCheck, Hourglass, MoveRight } from 'lucide-react';
import type { Produce } from '../../lib/farmmap/market.ts';
import { viss } from '../../lib/farmmap/market.ts';
import { activeLocale, useLang, useT } from '../../lib/i18n.ts';
import { CropShot } from './CropTiles.tsx';
import { SaleRoad } from './SaleRoad.tsx';
import { SettlementLines } from './SettlementBox.tsx';
import type { TradeFields } from './tradeApi.ts';
import { stepsDone, tradeStatus, turnFor, type SaleState, type Side, type Turn } from './tradeMath.ts';

type Sale = Omit<TradeFields, 'status'> &
  SaleState & { qty_kg: number; goods_price_mmk_kg: number | null; rejected_kg?: number; received_kg?: number; selectable?: boolean };

const amount = (n: number) => n.toLocaleString(activeLocale());

export function turnText(turn: Turn, me: Side, my: boolean): string {
  const mine = turn.who === me;
  const kg = turn.act === 'decide' ? amount(turn.kg) : '';
  const mmk = turn.act === 'pay' || turn.act === 'check-payment' ? amount(turn.mmk) : '';
  if (my) {
    switch (turn.act) {
      case 'choose': return mine ? 'ဤလယ်ယာကို ရွေးမည်၊ မရွေးမည် ဆုံးဖြတ်ပါ' : 'ဝယ်သူ ရွေးချယ်ရန် စောင့်နေသည်';
      case 'transport': return mine ? 'သယ်ယူရေး စီစဉ်ပါ' : 'လယ်သမား သယ်ယူရေး စီစဉ်ရန် စောင့်နေသည်';
      case 'confirm': return mine ? 'ကုန်ရောက်လျှင် အတည်ပြုပါ' : 'ဝယ်သူ ကုန်ရောက်ကြောင်း အတည်ပြုရန် စောင့်နေသည်';
      case 'pay': return mine ? `${mmk} MMK ပေးချေပါ` : `ဝယ်သူ ${mmk} MMK ပေးချေရန် စောင့်နေသည်`;
      case 'check-payment': return mine ? `${mmk} MMK ရမရ စစ်ဆေးပါ` : `သင်ပေးသော ${mmk} MMK ကို လယ်သမား စစ်ဆေးရန် စောင့်နေသည်`;
      case 'decide': return mine ? `လက်မခံသော ${kg} kg ကို ဆုံးဖြတ်ပါ` : `လက်မခံသော ${kg} kg ကို လယ်သမား ဆုံးဖြတ်ရန် စောင့်နေသည်`;
      case 'agree-price': return me === 'farmer' ? 'ဝယ်သူနှင့် ဈေးညှိပါ' : 'လယ်သမားနှင့် ဈေးညှိပါ';
      case 'closed': return me === 'farmer' ? 'ဤရောင်းချမှု ရပ်ဆိုင်းပြီး။ ကုန်သည် သင့်ထံ ပြန်ရောက်သည်။' : 'ဤရောင်းချမှု ရပ်ဆိုင်းပြီး';
      default: return 'ပြီးစီးပါပြီ။ လုပ်ရန် မကျန်တော့ပါ။';
    }
  }
  switch (turn.act) {
    case 'choose': return mine ? 'choose this farm, or leave it' : 'Waiting for the buyer to choose';
    case 'transport': return mine ? 'arrange transport' : 'Waiting for the farmer to arrange transport';
    case 'confirm': return mine ? 'confirm the delivery when it arrives' : 'Waiting for the buyer to confirm delivery';
    case 'pay': return mine ? `pay ${mmk} MMK` : `Waiting for the buyer to pay ${mmk} MMK`;
    case 'check-payment': return mine ? `check that ${mmk} MMK arrived` : `Waiting for the farmer to check your ${mmk} MMK`;
    case 'decide': return mine ? `decide about the ${kg} kg not accepted` : `Waiting for the farmer to decide about ${kg} kg not accepted`;
    case 'agree-price': return me === 'farmer' ? 'agree on a price with the buyer' : 'agree on a price with the farmer';
    case 'closed': return me === 'farmer' ? 'This sale ended. The goods are yours to sell again.' : 'This sale ended';
    default: return 'Finished. Nothing left to do.';
  }
}

export const TurnLine: React.FC<{ turn: Turn; side: Side; blocked?: boolean }> = ({ turn, side, blocked = false }) => {
  const my = useLang() === 'my';
  const mine = turn.who === side && !blocked;
  const Icon = mine ? MoveRight : turn.who ? Hourglass : CircleCheck;
  return (
    <span className="aq-turn" data-mine={mine} data-act={turn.act}>
      <Icon size={18} aria-hidden="true" />
      <span>
        {mine ? <b>{my ? 'သင့်အလှည့်: ' : 'Your turn: '}</b> : null}
        {blocked ? (my ? 'ယခု ရွေး၍ မရနိုင်ပါ' : 'This farm cannot be chosen now') : turnText(turn, side, my)}
      </span>
    </span>
  );
};

export const SaleCard: React.FC<{
  side: Side;
  name: string;
  produce: Produce;
  sale: Sale;
  km: number;
  children?: React.ReactNode;
}> = ({ side, name, produce, sale, km, children }) => {
  const t = useT();
  const my = useLang() === 'my';
  const turn = turnFor(sale, side);
  const done = stepsDone(sale);
  const closed = tradeStatus(sale.status) === 'closed';
  const delivered = sale.status === 'delivered';
  const blocked = side === 'buyer' && turn.act === 'choose' && sale.selectable === false;
  const kg = (n: number) => `${amount(n)} kg`;
  const stops = my
    ? [['chosen', 'ရွေးချယ်ပြီး'], ['deliver', 'ကုန်ရောက်'], ['paid', 'ငွေချေပြီး']]
    : [['chosen', 'Chosen'], ['deliver', 'Arrived'], ['paid', 'Paid']];
  return (
    <article className="aq-fm-mk-candidate aq-sale" data-status={sale.status} aria-label={name}>
      <div className="aq-sale-head">
        <CropShot crop={produce} size={56} />
        <div>
          <strong>{name}</strong>
          <span>{t(`farmMap.produce.${produce}`)}, {kg(sale.qty_kg)}</span>
        </div>
      </div>
      {closed ? null : (
        <SaleRoad
          label={my ? 'ရောင်းချမှု အဆင့်များ' : 'Sale progress'}
          stops={stops.map(([id, label], i) => ({ id, label, state: i < done ? 'done' : i === done ? 'next' : 'todo' }))}
        />
      )}
      <TurnLine turn={turn} side={side} blocked={blocked} />
      <dl className="aq-fm-facts">
        {delivered ? (
          <>
            <div><dt>{my ? 'ရောက်ရှိ' : 'Arrived'}</dt><dd>{kg(sale.arrived_kg ?? sale.received_kg ?? 0)}</dd></div>
            {sale.accepted_kg !== undefined ? <div><dt>{my ? 'လက်ခံ' : 'Accepted'}</dt><dd>{kg(sale.accepted_kg)}</dd></div> : null}
            {sale.rejected_kg ? <div><dt>{my ? 'လက်မခံ' : 'Not accepted'}</dt><dd>{kg(sale.rejected_kg)}{sale.reason ? <small>{sale.reason}</small> : null}</dd></div> : null}
          </>
        ) : (
          <>
            <div><dt>{my ? 'ပမာဏ' : 'Amount'}</dt><dd>{kg(sale.qty_kg)}{my ? <small>{t('farmMap.market.viss', { n: viss(sale.qty_kg).toLocaleString(activeLocale()) })}</small> : null}</dd></div>
            <div><dt>{my ? 'အကွာအဝေး' : 'Distance'}</dt><dd>{km} km</dd></div>
          </>
        )}
        <div>
          <dt>{my ? 'ကုန်ဈေး (တစ်ကီလို)' : 'Price per kg'}</dt>
          <dd>{sale.goods_price_mmk_kg === null ? (my ? 'မသတ်မှတ်ရသေး' : 'Not agreed yet') : `${amount(sale.goods_price_mmk_kg)} MMK`}</dd>
        </div>
      </dl>
      {sale.cancel_reason ? <p className="aq-fm-mk-quiet">{my ? 'အကြောင်းရင်း' : 'Reason'}: {sale.cancel_reason}</p> : null}
      {delivered && sale.settlement ? <SettlementLines value={sale.settlement} /> : null}
      {side === 'buyer' && sale.disputed_kg && turn.act !== 'decide' ? <p className="aq-fm-mk-hint">{my ? 'လက်မခံသော ကုန်ကို လယ်သမား ဆုံးဖြတ်ရန် ကျန်သည်။' : 'The farmer still has to decide what happens to the goods not accepted.'}</p> : null}
      {children}
    </article>
  );
};
