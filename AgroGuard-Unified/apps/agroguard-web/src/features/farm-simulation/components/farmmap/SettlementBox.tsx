import React, { useState } from 'react';
import { activeLocale, useLang } from '../../lib/i18n.ts';
import { AqButton } from '../aq/aqPrimitives.tsx';
import { cancelOffer, decideRejected, recordSettlement, type EntryBody, type Settlement, type TradeFields } from './tradeApi.ts';

const money = (n: number) => `${n.toLocaleString(activeLocale())} MMK`;
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function useAction(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (task: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    return task().then(onDone, (e) => setError(message(e))).finally(() => setBusy(false));
  };
  return { busy, error, run };
}

export const SettlementLines: React.FC<{ value: Settlement }> = ({ value }) => {
  const my = useLang() === 'my';
  const paid = value.received_mmk + value.credit_mmk;
  return (
    <div className="aq-fm-money" role="status">
      {value.outstanding_mmk === null ? (
        <p>{my ? 'သဘောတူဈေး မရှိသေးသဖြင့် ကျန်ငွေ မတွက်နိုင်ပါ။' : 'No agreed price, so the amount still owed is unknown.'}</p>
      ) : (
        <p className="aq-fm-money-due">{value.outstanding_mmk === 0 ? (my ? 'ငွေ အပြည့်ပေးပြီး' : 'Paid in full') : value.outstanding_mmk < 0 ? (my ? `ပိုပေးထားသောငွေ: ${money(-value.outstanding_mmk)}` : `Overpaid by ${money(-value.outstanding_mmk)}`) : `${my ? 'ကျန်ငွေ' : 'Still owed'}: ${money(value.outstanding_mmk)}`}</p>
      )}
      {value.owed_mmk ? <progress max={value.owed_mmk} value={Math.min(paid, value.owed_mmk)} aria-label={my ? 'ပေးပြီးသော ငွေ' : 'Paid so far'} /> : null}
      {value.owed_mmk !== null ? (
        <dl className="aq-fm-facts">
          <div><dt>{my ? 'လက်ခံသော ကုန်တန်ဖိုး' : 'Accepted goods'}</dt><dd>{money(value.owed_mmk)}</dd></div>
          <div><dt>{my ? 'လယ်သမား လက်ခံရရှိပြီး' : 'Received by farmer'}</dt><dd>{money(value.received_mmk)}</dd></div>
          {value.credit_mmk ? <div><dt>{my ? 'လျှော့ငွေ' : 'Credit'}</dt><dd>{money(value.credit_mmk)}</dd></div> : null}
        </dl>
      ) : null}
      {value.reported_mmk ? <p className="aq-fm-mk-quiet">{my ? 'ဝယ်သူပြောသော ပေးငွေ၊ လယ်သမား အတည်မပြုရသေးပါ' : 'Buyer reports paid, farmer has not confirmed'}: {money(value.reported_mmk)}</p> : null}
      {value.paid_marker && !value.funds_verified ? <p className="aq-fm-mk-quiet">{my ? 'ငွေရပြီဟု မှတ်ထားသော်လည်း ငွေလက်ခံမှတ်တမ်း မပြည့်စုံပါ။' : 'Marked as paid, but the received money is not fully recorded.'}</p> : null}
      {value.entries.map((e) => <p key={e.id} className="aq-fm-mk-quiet">{e.reference} · {e.kind === 'reversal' ? '−' : ''}{money(e.mmk)}{e.note ? ` · ${e.note}` : ''}</p>)}
    </div>
  );
};

const PaymentForm: React.FC<{ offerId: string; value: Settlement; onDone: () => void }> = ({ offerId, value, onDone }) => {
  const my = useLang() === 'my';
  const left = Math.max(0, (value.outstanding_mmk ?? 0) - value.reported_mmk);
  const [reference, setReference] = useState('');
  const [mmk, setMmk] = useState(left ? String(left) : '');
  const { busy, error, run } = useAction(onDone);
  return (
    <div className="aq-fm-mk-delivery">
      <label className="aq-fm-pr-field"><span>{my ? 'ပေးချေသော ငွေ (ကျပ်)' : 'Amount paid (MMK)'}</span><input className="aq-fm-input" inputMode="numeric" value={mmk} onChange={(e) => setMmk(e.target.value.replace(/\D/g, ''))} /></label>
      <label className="aq-fm-pr-field"><span>{my ? 'ငွေလွှဲ နံပါတ်' : 'Payment reference'}</span><input className="aq-fm-input" maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} /></label>
      <p className="aq-fm-mk-quiet">{my ? 'လက်ငင်းပေးပါက ရက်စွဲ ရေးပါ။ ဤအက်ပ်က ငွေမလွှဲပေးပါ။ လယ်သမားထံ အကြောင်းကြားခြင်းသာ ဖြစ်သည်။' : 'Paid in cash? Write the date. This app does not send money. It only tells the farmer you paid.'}</p>
      {error ? <p className="aq-fm-mk-error" role="alert">{error}</p> : null}
      <AqButton variant="primary" disabled={busy || !reference.trim() || !/^[1-9]\d*$/.test(mmk)} onClick={() => void run(() => recordSettlement(offerId, { kind: 'payment', reference: reference.trim(), mmk: Number(mmk) }))}>{my ? 'လယ်သမားထံ အကြောင်းကြားရန်' : 'Tell the farmer'}</AqButton>
    </div>
  );
};

export const BuyerPayment: React.FC<{ offerId: string; value: Settlement; onChanged: () => void }> = ({ offerId, value, onChanged }) => {
  const my = useLang() === 'my';
  const [open, setOpen] = useState(false);
  if ((value.outstanding_mmk ?? 0) <= value.reported_mmk) return null;
  return open ? (
    <PaymentForm offerId={offerId} value={value} onDone={() => { setOpen(false); onChanged(); }} />
  ) : (
    <AqButton variant="primary" onClick={() => setOpen(true)}>{my ? 'ငွေပေးပြီးပါပြီ' : 'I have paid'}</AqButton>
  );
};

export const ReportedPayments: React.FC<{ offerId: string; value: Settlement; onChanged: () => void }> = ({ offerId, value, onChanged }) => {
  const my = useLang() === 'my';
  const { busy, error, run } = useAction(onChanged);
  const waiting = value.entries.filter((e) => e.kind === 'payment' && e.status === 'reported' && !value.entries.some((other) => other.reverses === e.reference));
  if (!waiting.length) return null;
  return (
    <div className="aq-fm-mk-delivery">
      {waiting.map((e) => (
        <AqButton key={e.id} variant="primary" disabled={busy} onClick={() => void run(() => recordSettlement(offerId, { kind: 'payment', reference: e.reference, mmk: e.mmk }))}>
          {my ? `${money(e.mmk)} ရပြီး` : `${money(e.mmk)} arrived`}
        </AqButton>
      ))}
      <p className="aq-fm-mk-quiet">{my ? 'ငွေ မရသေးပါက မနှိပ်ပါနှင့်။ ဝယ်သူကို ဆက်သွယ်ပါ။' : 'If the money has not arrived, do not press this. Contact the buyer.'}</p>
      {error ? <p className="aq-fm-mk-error" role="alert">{error}</p> : null}
    </div>
  );
};

export const FarmerSettlement: React.FC<{ offerId: string; value: Settlement; onChanged: () => void }> = ({ offerId, value, onChanged }) => {
  const my = useLang() === 'my';
  const [kind, setKind] = useState<EntryBody['kind']>('payment');
  const [reference, setReference] = useState('');
  const [mmk, setMmk] = useState('');
  const [note, setNote] = useState('');
  const [reverses, setReverses] = useState('');
  const { busy, error, run } = useAction(() => {
    setReference('');
    setMmk('');
    setNote('');
    onChanged();
  });
  const undone = new Set(value.entries.map((e) => e.reverses));
  const open = value.entries.filter((e) => e.kind !== 'reversal' && !undone.has(e.reference));
  const amountOk = kind === 'reversal' ? Boolean(reverses) : /^[1-9]\d*$/.test(mmk);
  const ready = reference.trim() && amountOk && (kind === 'payment' || note.trim());
  const save = () => run(() => recordSettlement(offerId, { kind, reference: reference.trim(), ...(kind === 'reversal' ? { reverses } : { mmk: Number(mmk) }), ...(note.trim() ? { note: note.trim() } : {}) }));
  return (
    <>
      <ReportedPayments offerId={offerId} value={value} onChanged={onChanged} />
      <details className="aq-fm-group">
        <summary>{my ? 'ရငွေ မှတ်တမ်းတင်ရန်' : 'Record money received'}</summary>
        <div className="aq-fm-mk-delivery">
          <label className="aq-fm-pr-field"><span>{my ? 'အမျိုးအစား' : 'Type'}</span>
            <select className="aq-fm-select" value={kind} onChange={(e) => setKind(e.target.value as EntryBody['kind'])}>
              <option value="payment">{my ? 'ငွေရရှိ' : 'Money received'}</option>
              <option value="credit">{my ? 'လျှော့ပေးငွေ' : 'Credit to buyer'}</option>
              <option value="reversal" disabled={!open.length}>{my ? 'မှားယွင်းမှု ပြင်ရန်' : 'Undo a wrong entry'}</option>
            </select>
          </label>
          <label className="aq-fm-pr-field"><span>{my ? 'ငွေလွှဲ ရည်ညွှန်းနံပါတ်' : 'Payment reference'}</span><input className="aq-fm-input" maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} /></label>
          {kind === 'payment' ? <p className="aq-fm-mk-quiet">{my ? 'လက်ငင်းငွေ ရပါက ရက်စွဲ ရေးပါ။ ဥပမာ "Cash 30 Dec"' : 'Paid in cash? Write the date, for example "Cash 30 Dec".'}</p> : null}
          {kind === 'reversal' ? (
            <label className="aq-fm-pr-field"><span>{my ? 'ပြင်မည့် မှတ်တမ်း' : 'Entry to undo'}</span>
              <select className="aq-fm-select" value={reverses} onChange={(e) => setReverses(e.target.value)}>
                <option value="">—</option>
                {open.map((e) => <option key={e.id} value={e.reference}>{e.reference} · {money(e.mmk)}</option>)}
              </select>
            </label>
          ) : (
            <label className="aq-fm-pr-field"><span>{my ? 'ငွေပမာဏ (ကျပ်)' : 'Amount (MMK)'}</span><input className="aq-fm-input" inputMode="numeric" value={mmk} onChange={(e) => setMmk(e.target.value.replace(/\D/g, ''))} /></label>
          )}
          {kind !== 'payment' ? <label className="aq-fm-pr-field"><span>{my ? 'အကြောင်းရင်း' : 'Reason'}</span><input className="aq-fm-input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label> : null}
          {error ? <p className="aq-fm-mk-error" role="alert">{error}</p> : null}
          <AqButton variant="primary" disabled={busy || !ready} onClick={() => void save()}>{my ? 'သိမ်းရန်' : 'Save entry'}</AqButton>
        </div>
      </details>
    </>
  );
};

export const RejectedGoods: React.FC<{ offerId: string; row: TradeFields; onChanged: () => void }> = ({ offerId, row, onChanged }) => {
  const my = useLang() === 'my';
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction(onChanged);
  if (!row.disputed_kg) return null;
  return (
    <div className="aq-fm-mk-delivery">
      <p className="aq-fm-mk-hint">{my ? `ပယ်ချခံရသော ${row.disputed_kg} kg ကို ဆုံးဖြတ်ပြီးမှ ပြန်ရောင်းနိုင်ပါသည်။` : `${row.disputed_kg} kg was not accepted. It cannot be sold again until you decide.`}{row.reason ? ` ${row.reason}` : ''}</p>
      <label className="aq-fm-pr-field"><span>{my ? 'စစ်ဆေးတွေ့ရှိချက်' : 'What you checked'}</span><input className="aq-fm-input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {error ? <p className="aq-fm-mk-error" role="alert">{error}</p> : null}
      <div className="aq-fm-mk-offer-actions">
        <AqButton disabled={busy || !note.trim()} onClick={() => void run(() => decideRejected(offerId, 'return-to-stock', note.trim()))}>{my ? 'ရောင်းရန် ပြန်ထည့်' : 'Return to stock'}</AqButton>
        <AqButton variant="ghost" disabled={busy || !note.trim()} onClick={() => void run(() => decideRejected(offerId, 'written-off', note.trim()))}>{my ? 'ဆုံးရှုံးဟု မှတ်' : 'Write off'}</AqButton>
      </div>
    </div>
  );
};

export const CancelSale: React.FC<{ offerId: string; onChanged: () => void }> = ({ offerId, onChanged }) => {
  const my = useLang() === 'my';
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction(onChanged);
  return (
    <details className="aq-fm-group">
      <summary>{my ? 'ဤရောင်းချမှု ပယ်ဖျက်ရန်' : 'Cancel this sale'}</summary>
      <label className="aq-fm-pr-field"><span>{my ? 'အကြောင်းရင်း' : 'Reason'}</span><input className="aq-fm-input" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      {error ? <p className="aq-fm-mk-error" role="alert">{error}</p> : null}
      <AqButton variant="danger" disabled={busy || !reason.trim()} onClick={() => void run(() => cancelOffer(offerId, reason.trim()))}>{my ? 'ပယ်ဖျက်မည်' : 'Cancel sale'}</AqButton>
    </details>
  );
};
