import React, { useState } from 'react';
import { ChevronDown, ChevronUp, PackageCheck } from 'lucide-react';
import { goodsPrice, type Candidate } from '../../lib/farmmap/market.ts';
import { activeLocale, useLang, useT, type Key } from '../../lib/i18n.ts';
import { AqButton } from '../aq/aqPrimitives.tsx';
import { CancelSale, SettlementLines } from './SettlementBox.tsx';
import { confirmArrival, tradeOf } from './tradeApi.ts';

const mmk = (n: number) => n.toLocaleString(activeLocale());
const vehicleKey = (name: string) => `farmMap.haul.vehicle.${name.replace(/ /g, '-')}` as Key;
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const DeliveryForm: React.FC<{ row: Candidate; onDone: () => void }> = ({ row, onDone }) => {
  const t = useT();
  const my = useLang() === 'my';
  const [received, setReceived] = useState(String(row.qty_kg));
  const [rejected, setRejected] = useState('0');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const arrived = Number(received);
  const bad = Number(rejected);
  const valid = received !== '' && arrived <= row.qty_kg && bad <= arrived && (!bad || Boolean(reason.trim()));
  const save = () => {
    setError('');
    setBusy(true);
    confirmArrival(row.id, { arrived_kg: arrived, rejected_kg: bad, ...(reason.trim() ? { reason: reason.trim() } : {}) }).then(onDone, (e) => setError(message(e))).finally(() => setBusy(false));
  };
  return (
    <div className="aq-fm-mk-delivery">
      <label className="aq-fm-pr-field"><span>{my ? 'ရောက်ရှိသော kg အားလုံး' : 'Total kg that arrived'}</span><input className="aq-fm-input" inputMode="numeric" value={received} onChange={(e) => setReceived(e.target.value.replace(/\D/g, ''))} /></label>
      <label className="aq-fm-pr-field"><span>{t('farmMap.buyer.rejected')}</span><input className="aq-fm-input" inputMode="numeric" value={rejected} onChange={(e) => setRejected(e.target.value.replace(/\D/g, ''))} /></label>
      <label className="aq-fm-pr-field"><span>{bad ? (my ? 'လက်မခံသည့် အကြောင်းရင်း' : 'Why it was not accepted') : t('farmMap.buyer.rejectReason')}</span><input className="aq-fm-input" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      {bad <= arrived ? <p className="aq-fm-mk-quiet" aria-live="polite">{my ? 'လက်ခံသည်' : 'Accepted'}: {mmk(arrived - bad)} kg</p> : null}
      {error ? <p className="aq-fm-mk-error" role="alert">{t('farmMap.market.error', { error })}</p> : null}
      <AqButton variant="primary" disabled={busy || !valid} onClick={save}>{t('farmMap.buyer.saveDelivery')}</AqButton>
    </div>
  );
};

export const CandidateTransport: React.FC<{ row: Candidate; action: React.ReactNode; onChanged: () => void }> = ({ row, action, onChanged }) => {
  const t = useT();
  const my = useLang() === 'my';
  const trade = tradeOf(row);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const best = row.transport[0];
  const price = goodsPrice(row);

  if (row.status === 'delivered') {
    const agreed = trade.settlement?.agreed_mmk_kg ?? null;
    return (
      <>
        <dl className="aq-fm-facts">
          <div><dt>{my ? 'ရောက်ရှိ' : 'Arrived'}</dt><dd>{mmk(trade.arrived_kg ?? row.received_kg ?? 0)} kg</dd></div>
          {row.rejected_kg ? <div><dt>{my ? 'ပယ်ချ' : 'Not accepted'}</dt><dd>{mmk(row.rejected_kg)} kg{trade.reason ? <small>{trade.reason}</small> : null}</dd></div> : null}
          {trade.accepted_kg !== undefined ? <div><dt>{my ? 'လက်ခံ' : 'Accepted'}</dt><dd>{mmk(trade.accepted_kg)} kg</dd></div> : null}
          {agreed !== null ? <div><dt>{my ? 'သဘောတူဈေး' : 'Agreed price'}</dt><dd>{mmk(agreed)} MMK / kg</dd></div> : null}
        </dl>
        {trade.disputed_kg ? <p className="aq-fm-mk-hint">{my ? 'ပယ်ချထားသော ကုန်ကို လယ်သမား ဆုံးဖြတ်ရန် ကျန်သည်။' : 'The farmer still has to decide what happens to the goods not accepted.'}</p> : null}
        {trade.settlement ? <SettlementLines value={trade.settlement} /> : null}
      </>
    );
  }

  return (
    <div className="aq-fm-mk-transport">
      {best ? (
        <>
          {price !== null && row.landed_low !== null && row.landed_high !== null ? (
            <>
              <p className="aq-fm-mk-landed">{t('farmMap.buyer.landed', { low: mmk(row.landed_low), high: mmk(row.landed_high) })}</p>
              <p className="aq-fm-mk-quiet">{t(row.landed_basis === 'ask' ? 'farmMap.buyer.landedAsk' : 'farmMap.buyer.landedOffer', { price: mmk(price) })}</p>
            </>
          ) : (
            <p className="aq-fm-mk-quiet">{t('farmMap.buyer.landedNone')}</p>
          )}
          <p className="aq-fm-mk-quiet">
            {t('farmMap.buyer.transport', { low: mmk(best.low_mmk), high: mmk(best.high_mmk) })}
            {best.trips > 1 ? `, ${t('farmMap.buyer.trips', { n: best.trips })}` : ''}
          </p>
          {row.pool && row.pool.members.length > 1 && row.pool.vehicle ? (
            <p className="aq-fm-mk-quiet">{t('farmMap.buyer.pooled', { n: row.pool.members.length, vehicle: t(vehicleKey(row.pool.vehicle)), total: mmk(row.pool.fare_total) })}</p>
          ) : null}
          <button type="button" className="aq-fm-mk-link" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t('farmMap.buyer.transportOptions')}
            {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>
          {open ? (
            <ul className="aq-fm-mk-options">
              {row.transport.map((o) => (
                <li key={o.vehicle} className={o.fits ? '' : 'is-off'}>
                  <span>{t('farmMap.buyer.transportRow', { vehicle: t(vehicleKey(o.vehicle)), low: mmk(o.low_mmk), high: mmk(o.high_mmk), lowKg: mmk(o.low_per_kg), highKg: mmk(o.high_per_kg) })}{o.trips > 1 ? `, ${t('farmMap.buyer.trips', { n: o.trips })}` : ''}</span>
                  <span className="aq-fm-mk-quiet">{o.reasons.map((r) => t(`farmMap.buyer.reason.${r}` as Key)).join(', ')}</span>
                </li>
              ))}
              <li className="aq-fm-mk-quiet">{t('farmMap.buyer.transportNote')}</li>
            </ul>
          ) : null}
        </>
      ) : null}
      {action}
      {row.status === 'selected' ? (
        <>
          {closing ? <DeliveryForm row={row} onDone={() => { setClosing(false); onChanged(); }} /> : (
            <AqButton variant="primary" onClick={() => setClosing(true)}><PackageCheck size={16} aria-hidden="true" />{t('farmMap.buyer.confirm')}</AqButton>
          )}
          <CancelSale offerId={row.id} onChanged={onChanged} />
        </>
      ) : null}
    </div>
  );
};
