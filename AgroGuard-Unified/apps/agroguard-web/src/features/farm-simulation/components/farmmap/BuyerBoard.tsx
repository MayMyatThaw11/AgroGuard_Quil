import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Navigation, Plus } from 'lucide-react';
import { buyerKind as savedBuyerKind } from '../../../../lib/account.js';
import { activeSession } from '../../lib/session.ts';
import { ApiError } from '../../lib/apiError.ts';
import type { RouteStop } from '../../lib/farmmap/engine/engineTypes.ts';
import {
  getOutlook,
  goodsPrice,
  kgStep,
  outlookTone,
  myPreorders,
  postPreorder,
  preorderOffers,
  PRODUCE,
  selectOffer,
  sortByLanded,
  type Candidate,
  type MyPreorder,
  type Outlook,
  type Produce,
  viss,
} from '../../lib/farmmap/market.ts';
import { farmerRecordText } from '../../lib/farmmap/seasonMatch.ts';
import { activeLocale, shortDate, useLang, useT, type Key } from '../../lib/i18n.ts';
import { AqButton } from '../aq/aqPrimitives.tsx';
import { CandidateTransport } from './CandidateTransport.tsx';
import { CoopFarmers } from './CoopFarmers.tsx';
import { DetailSection } from './detailParts.tsx';
import { SeasonOrdersBuyer } from './SeasonMatch.tsx';
import { tradeOf, type RiceForm } from './tradeApi.ts';
import { tradeStatus } from './tradeMath.ts';
import { MoreRows } from './uxParts.tsx';
import { HalfNote, LEVEL_KEY, SupplyBars, TownOutlook, useWeight } from './TownOutlook.tsx';

export interface BuyerPlace {
  town: string;
  lat: number;
  lon: number;
}

const produceKey = (p: Produce) => `farmMap.produce.${p}` as Key;
const kindKey = (kind: string) => `farmMap.market.kind.${kind}` as Key;
const day = (iso: string | null) => (iso ? shortDate(new Date(`${iso}T00:00:00`)) : '');
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const CRITERIA: Record<string, [string, string]> = {
  form: ['paddy or milled rice', 'စပါး သို့မဟုတ် ဆန်'],
  grade: ['grade', 'အဆင့်'],
  moisture: ['moisture', 'အစိုဓာတ်'],
  window: ['ready date', 'အသင့်ဖြစ်မည့်ရက်'],
};

function unmet(row: Candidate, my: boolean): string | null {
  const open = (tradeOf(row).checks ?? []).filter((c) => c.result !== 'pass' && (c.required !== null || c.actual !== null));
  if (!open.length) return null;
  return open.map((c) => `${CRITERIA[c.criterion][my ? 1 : 0]}: ${c.result === 'unknown' ? (my ? 'စစ်ဆေးချက် မရှိသေးပါ' : 'needs an inspection') : (my ? 'မကိုက်ညီပါ' : 'does not match')}`).join(', ');
}

function stageOf(row: Candidate): { tone: 'ok' | 'watch' | 'info'; en: string; my: string } {
  if (tradeStatus(row.status) === 'closed') return { tone: 'info', en: 'Ended', my: 'ရပ်ဆိုင်းပြီး' };
  if (row.status === 'candidate') return row.selectable === false
    ? { tone: 'watch', en: 'Not available', my: 'မရနိုင်ပါ' }
    : { tone: 'watch', en: 'Your choice', my: 'သင် ရွေးရန်' };
  if (row.status === 'selected') return { tone: 'info', en: 'Waiting for delivery', my: 'ကုန်ရောက်ရန် စောင့်နေသည်' };
  const owed = tradeOf(row).settlement?.outstanding_mmk ?? null;
  if (owed === null) return { tone: 'info', en: 'Arrived', my: 'ရောက်ရှိပြီး' };
  return owed > 0 ? { tone: 'watch', en: 'Payment due', my: 'ငွေပေးရန် ကျန်သည်' } : { tone: 'ok', en: 'Complete', my: 'ပြီးစီး' };
}

function commitment(row: Candidate, my: boolean): string {
  const price = goodsPrice(row);
  if (price === null) return my ? 'ဈေး မသတ်မှတ်ရသေးပါ။ မရွေးမီ လယ်သမားနှင့် ဈေးညှိပါ။' : 'No price is set. Agree on a price with the farmer before you select.';
  const total = (price * row.qty_kg).toLocaleString(activeLocale());
  const kg = row.qty_kg.toLocaleString(activeLocale());
  return my
    ? `ရွေးချယ်လျှင် ${kg} kg အတွက် ${total} MMK နှင့် သယ်ယူခ ပေးရန် သဘောတူသည်။ လက်ခံသော kg အတွက်သာ ပေးရမည်။`
    : `If you select this farm, you agree to pay ${total} MMK for ${kg} kg, plus transport. You pay the farmer only for the kg you accept.`;
}

const Candidates: React.FC<{ order: MyPreorder; place?: BuyerPlace; onDirections: (from: RouteStop, to: RouteStop) => void }> = ({ order, place, onDirections }) => {
  const t = useT();
  const my = useLang() === 'my';
  const weight = useWeight();
  const [rows, setRows] = useState<Candidate[] | null>(null);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const offersAbort = useRef<AbortController | null>(null);
  const load = useCallback(() => {
    offersAbort.current?.abort();
    const ac = new AbortController();
    offersAbort.current = ac;
    preorderOffers(order.id).then(
      (next) => {
        if (!ac.signal.aborted) setRows(next);
      },
      (e) => {
        if (!ac.signal.aborted) setError(message(e));
      },
    );
  }, [order.id]);
  useEffect(() => {
    load();
    return () => offersAbort.current?.abort();
  }, [load]);
  if (error && rows === null) return <p className="aq-fm-mk-error" role="alert">{t('farmMap.market.error', { error })}</p>;
  if (rows === null) return <p className="aq-fm-mk-quiet">…</p>;
  if (!rows.length && !error) return <p className="aq-fm-mk-quiet">{t('farmMap.buyer.noOffers')}</p>;
  return (
    <div className="aq-fm-mk-candidates" role="group" aria-label={t('farmMap.buyer.candidates')}>
      {conflict ? (
        <p className="aq-fm-mk-error" role="alert">
          {my
            ? 'ပမာဏ ပြောင်းလဲသွားသဖြင့် ဤကမ်းလှမ်းချက်ကို မရွေးချယ်ရသေးပါ။ ပမာဏအသစ်ကို ပြန်ညှိပါ။'
            : 'Availability changed. This offer was not selected. Agree on a new quantity before trying again.'}
        </p>
      ) : null}
      {error ? <p className="aq-fm-mk-error" role="alert">{t('farmMap.market.error', { error })}</p> : null}
      {sortByLanded(rows).map((row) => {
        const name = [row.farmer_name ?? t('farmMap.buyer.farm'), row.farm_town].filter(Boolean).join(', ');
        const stage = stageOf(row);
        return (
          <article key={row.id} className="aq-fm-mk-candidate" aria-label={name}>
            <div className="aq-fm-cand-top">
              <strong>{name}</strong>
              <span className={`aq-fm-mk-level is-${stage.tone}`}><i aria-hidden="true" />{my ? stage.my : stage.en}</span>
            </div>
            {row.status === 'delivered' ? null : (
              <dl className="aq-fm-facts">
                <div><dt>{my ? 'ပမာဏ' : 'Amount'}</dt><dd>{row.qty_kg.toLocaleString(activeLocale())} kg{my ? <small>{t('farmMap.market.viss', { n: viss(row.qty_kg).toLocaleString(activeLocale()) })}</small> : null}</dd></div>
                {row.ready_on ? <div><dt>{my ? 'အဆင်သင့်ဖြစ်မည့်ရက်' : 'Ready'}</dt><dd>{day(row.ready_on)}</dd></div> : null}
                <div><dt>{my ? 'အကွာအဝေး' : 'Distance'}</dt><dd>{row.km} km</dd></div>
              </dl>
            )}
            {row.reliability ? <p className="aq-fm-mk-quiet">{farmerRecordText(row.reliability, t)}</p> : null}
            <CandidateTransport row={row} onChanged={load} action={
              tradeStatus(row.status) === 'closed' ? null : row.status !== 'candidate' ? (
                row.status === 'selected' && place && row.farm_lat !== undefined && row.farm_lon !== undefined ? (
                  <AqButton onClick={() => onDirections({ id: 'buyer', label: place.town, lat: place.lat, lon: place.lon }, { id: row.id, label: name, lat: row.farm_lat as number, lon: row.farm_lon as number })}>
                    <Navigation size={16} aria-hidden="true" />{t('farmMap.market.directions')}
                  </AqButton>
                ) : null
              ) : row.selectable === false ? (
                <>
                  <p className="aq-fm-mk-hint">{unmet(row, my) ?? (my ? 'ပမာဏအပြည့် မရနိုင်ပါ' : 'Full amount unavailable')}</p>
                  <div className="aq-fm-mk-offer-actions">
                    <AqButton disabled><CheckCircle2 size={16} aria-hidden="true" />{t('farmMap.buyer.select')}</AqButton>
                    <AqButton onClick={() => { setConflict(false); setError(''); load(); }}>{my ? 'ပြန်စစ်ရန်' : 'Refresh'}</AqButton>
                  </div>
                </>
              ) : (
                <>
                  <p className="aq-fm-mk-hint">{commitment(row, my)}</p>
                  <AqButton variant="primary" disabled={selecting} onClick={() => {
                    setError('');
                    setConflict(false);
                    setSelecting(true);
                    void selectOffer(order.id, row.id).then(load, (e) => {
                      if (e instanceof ApiError && e.status === 409) {
                        setConflict(true);
                        setRows(current => current?.map(offer => offer.id === row.id ? { ...offer, selectable: false } : offer) ?? null);
                        load();
                      } else setError(message(e));
                    }).finally(() => setSelecting(false));
                  }}>
                    <CheckCircle2 size={16} aria-hidden="true" />{t('farmMap.buyer.select')}
                  </AqButton>
                </>
              )
            } />
          </article>
        );
      })}
    </div>
  );
};

const SupplyChart: React.FC<{ town: string; on: string; onPick: (p: Produce) => void }> = ({ town, on, onPick }) => {
  const t = useT();
  const [rows, setRows] = useState<Outlook[] | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    setRows(null);
    void Promise.allSettled(PRODUCE.map((p) => getOutlook(town, p, on))).then((all) => {
      if (ac.signal.aborted) return;
      const found = all.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
      setRows(found.filter((o) => o.supply_kg > 0 || o.demand_kg > 0).sort((a, b) => b.supply_kg - a.supply_kg));
    });
    return () => {
      ac.abort();
    };
  }, [town, on]);
  const max = Math.max(0, ...(rows ?? []).flatMap((o) => [o.supply_kg, o.demand_kg]));
  return (
    <DetailSection className="aq-fm-mk-supply">
      <p className="aq-fm-mk-subhead">{t('farmMap.buyer.supplyTitle', { town })}</p>
      <p className="aq-fm-mk-quiet">{t('farmMap.buyer.supplyHint')}</p>
      <p className="aq-fm-mk-legend" aria-hidden="true">
        <span className="is-supply">{t('farmMap.market.chart.supply')}</span>
        <span className="is-demand">{t('farmMap.market.chart.demand')}</span>
        <span className="is-early">{t('farmMap.market.chart.early')}</span>
      </p>
      {rows?.some((o) => o.demand_kg > 0) ? <HalfNote /> : null}
      {rows === null ? <p className="aq-fm-mk-quiet">…</p> : null}
      {rows && !rows.length ? <p className="aq-fm-mk-quiet">{t('farmMap.buyer.supplyEmpty', { town })}</p> : null}
      {rows?.map((o) => (
        <button key={o.produce} type="button" className="aq-fm-mk-supply-row" onClick={() => onPick(o.produce)}>
          <span className="aq-fm-mk-supply-head">
            <strong>{t(produceKey(o.produce))}</strong>
            <span className={`aq-fm-mk-level is-${outlookTone(o.level)}`}><i aria-hidden="true" />{t(LEVEL_KEY[o.level])}</span>
          </span>
          <SupplyBars supply={o.supply_kg} demand={o.demand_kg} max={max} early={o.coverage.label === 'early'} />
        </button>
      ))}
    </DetailSection>
  );
};

export const BuyerBoard: React.FC<{
  place?: BuyerPlace;
  onDirections: (from: RouteStop, to: RouteStop) => void;
  onRequestLocation?: () => void;
}> = ({ place, onDirections, onRequestLocation }) => {
  const t = useT();
  const my = useLang() === 'my';
  const weight = useWeight();
  const session = activeSession();
  const kind = session?.workspace === 'buyer' ? session.buyer_kind ?? '' : savedBuyerKind() ?? 'cooperative';
  const [open, setOpen] = useState(false);
  const [produce, setProduce] = useState<Produce>('tomato');
  const [form, setForm] = useState<RiceForm | ''>('');
  const [grade, setGrade] = useState('');
  const [moisture, setMoisture] = useState('');
  const [kg, setKg] = useState(() => (kgStep(kind) === 1 ? 10 : 1000));
  const [needed, setNeeded] = useState(() => inDays(21));
  const [town, setTown] = useState(place?.town ?? '');
  const [price, setPrice] = useState('');
  const [orders, setOrders] = useState<MyPreorder[]>([]);
  const [outlook, setOutlook] = useState<Outlook | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const [registering, setRegistering] = useState(false);

  const ordersAbort = useRef<AbortController | null>(null);
  const loadOrders = useCallback(() => {
    ordersAbort.current?.abort();
    const ac = new AbortController();
    ordersAbort.current = ac;
    myPreorders().then(
      (next) => {
        if (!ac.signal.aborted) setOrders(next);
      },
      (e) => {
        if (!ac.signal.aborted) setError(message(e));
      },
    );
  }, []);
  useEffect(() => {
    loadOrders();
    return () => ordersAbort.current?.abort();
  }, [loadOrders]);
  useEffect(() => {
    if (place?.town) setTown(place.town);
  }, [place?.town]);
  useEffect(() => {
    if (!place) {
      setOutlook(null);
      return undefined;
    }
    const ac = new AbortController();
    getOutlook(town, produce, needed).then(
      (o) => {
        if (!ac.signal.aborted) setOutlook(o);
      },
      () => {
        if (!ac.signal.aborted) setOutlook(null);
      },
    );
    return () => {
      ac.abort();
    };
  }, [place, town, produce, needed]);

  const post = async () => {
    if (!place) return;
    setError('');
    try {
      await postPreorder({ produce, qty_kg: kg, needed_by: needed, town, lat: place.lat, lon: place.lon, ...(price ? { price_offer_mmk_kg: Number(price) } : {}),
        ...(produce === 'rice' ? { form } : {}),
        spec: { ...(grade.trim() ? { grade: grade.trim() } : {}), ...(moisture ? { max_moisture_pct: Number(moisture) } : {}) },
      } as Parameters<typeof postPreorder>[0]);
      setFlash(t('farmMap.buyer.posted'));
      setOpen(false);
      loadOrders();
    } catch (e) {
      setError(message(e));
    }
  };

  const farmers = place && kind === 'cooperative' ? <CoopFarmers by={kind} point={{ lat: place.lat, lon: place.lon }} onRegistering={setRegistering} /> : null;

  return (
    <div className="aq-fm-mk" data-ui-panel="buyer">
      {registering ? null : (
        <>
          <DetailSection className="is-head">
            <h2 className="aq-title">{t('farmMap.buyer.title')}</h2>
            {place ? (
              <>
                <p className="aq-meta">{kind ? t(kindKey(kind)) + ', ' : ''}{place.town}</p>
                <AqButton variant="primary" large onClick={() => setOpen((v) => !v)}><Plus size={15} aria-hidden="true" />{t('farmMap.buyer.post')}</AqButton>
              </>
            ) : onRequestLocation ? (
              <AqButton variant="primary" large onClick={onRequestLocation}>
                <Plus size={15} aria-hidden="true" />
                {my ? 'အော်ဒါအသစ်တင်ရန် နေရာသတ်မှတ်ပါ' : 'Set delivery location to post'}
              </AqButton>
            ) : null}
            {flash ? <p className="aq-fm-mk-flash" role="status">{flash}</p> : null}
          </DetailSection>

          {place && open ? (
            <DetailSection className="aq-fm-mk-form">
              <div className="aq-fm-mk-fields">
                <label>
                  <span>{t('farmMap.market.produce')}</span>
                  <select className="aq-fm-select" value={produce} onChange={(e) => setProduce(e.target.value as Produce)}>
                    {PRODUCE.map((p) => <option key={p} value={p}>{t(produceKey(p))}</option>)}
                  </select>
                </label>
                {produce === 'rice' ? (
                  <label>
                    <span>{my ? 'စပါး သို့မဟုတ် ဆန်' : 'Paddy or milled rice'}</span>
                    <select className="aq-fm-select" value={form} onChange={(e) => setForm(e.target.value as RiceForm | '')}>
                      <option value="">{my ? 'ရွေးပါ…' : 'Choose…'}</option>
                      <option value="paddy">{my ? 'စပါး (အခွံပါ)' : 'Paddy (with husk)'}</option>
                      <option value="milled">{my ? 'ဆန် (ကြိတ်ပြီး)' : 'Milled rice'}</option>
                    </select>
                  </label>
                ) : null}
                <label>
                  <span>{t('farmMap.market.kg')}</span>
                  <input className="aq-fm-input" type="number" min={1} step={kgStep(kind)} inputMode="numeric" value={kg} onChange={(e) => setKg(Math.max(1, Number(e.target.value) || 1))} />
                </label>
                <label>
                  <span>{t('farmMap.buyer.neededBy')}</span>
                  <input className="aq-fm-input" type="date" value={needed} onChange={(e) => setNeeded(e.target.value)} />
                </label>
                <label>
                  <span>{t('farmMap.buyer.town')}</span>
                  <input className="aq-fm-input" value={town} maxLength={80} onChange={(e) => setTown(e.target.value)} />
                </label>
                <label>
                  <span>{t('farmMap.buyer.price')}</span>
                  <input className="aq-fm-input" type="number" min={1} inputMode="numeric" value={price} placeholder={t('farmMap.market.noOfferPrice')} onChange={(e) => setPrice(e.target.value)} />
                </label>
                <label>
                  <span>{my ? 'အဆင့် (မဖြစ်မနေ မလို)' : 'Grade needed (optional)'}</span>
                  <input className="aq-fm-input" value={grade} maxLength={60} onChange={(e) => setGrade(e.target.value)} />
                </label>
                <label>
                  <span>{my ? 'အများဆုံး အစိုဓာတ် % (မဖြစ်မနေ မလို)' : 'Most moisture allowed, % (optional)'}</span>
                  <input className="aq-fm-input" type="number" min={5} max={40} step="0.1" inputMode="decimal" value={moisture} onChange={(e) => setMoisture(e.target.value)} />
                </label>
              </div>
              <AqButton variant="primary" large disabled={produce === 'rice' && !form} onClick={() => void post()}>{t('farmMap.buyer.postNow')}</AqButton>
            </DetailSection>
          ) : null}

          {open && outlook ? <TownOutlook outlook={outlook} produceWord={t(produceKey(produce))} /> : null}

          {place && !open ? <SupplyChart town={place.town} on={needed} onPick={(p) => { setProduce(p); setOpen(true); }} /> : null}

          <DetailSection>
            <p className="aq-fm-mk-subhead">{t('farmMap.buyer.mine')}</p>
            {error ? <p className="aq-fm-mk-error" role="alert">{t('farmMap.market.error', { error })}</p> : null}
            {!orders.length ? <p className="aq-fm-mk-quiet">{t('farmMap.buyer.none')}</p> : null}
            <MoreRows rows={orders}>{(shown) => shown.map((order) => (
              <div key={order.id} className="aq-fm-mk-offer">
                <button type="button" className="aq-fm-mk-order-head" aria-expanded={expanded === order.id} onClick={() => setExpanded(expanded === order.id ? null : order.id)}>
                  <span className="aq-fm-order-name">
                    <strong>{order.form ? (order.form === 'paddy' ? (my ? 'စပါး' : 'Paddy rice') : (my ? 'ဆန်' : 'Milled rice')) : t(produceKey(order.produce))}</strong>
                    <span>{t('farmMap.market.needs', { w: weight(order.qty_kg), date: day(order.needed_by) })}</span>
                    <span className="aq-fm-mk-quiet">{t('farmMap.buyer.offers', { n: order.offers })}</span>
                  </span>
                  {expanded === order.id ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                </button>
                {expanded === order.id ? <Candidates order={order} place={place} onDirections={onDirections} /> : null}
              </div>
            ))}</MoreRows>
          </DetailSection>
          {place ? <SeasonOrdersBuyer place={place} /> : null}
        </>
      )}
      {farmers}
    </div>
  );
};
