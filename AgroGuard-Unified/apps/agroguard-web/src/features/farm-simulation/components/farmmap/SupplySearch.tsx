import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, MapPin, Plus, Search, ShoppingBasket } from 'lucide-react';
import { buyerKind as savedBuyerKind } from '../../../../lib/account.js';
import { activeSession } from '../../lib/session.ts';
import { kgStep, myPreorders, postPreorder, PRODUCE, type MyPreorder, type Produce } from '../../lib/farmmap/market.ts';
import { askFarmsBody } from '../../lib/farmmap/supplyAsk.ts';
import { bandTone, basisText, getSurplus, landedText, pickedKg, saveSearch, type SearchQuery, type SupplyResult, type SurplusTown } from '../../lib/farmmap/supplySearch.ts';
import { buySteps } from '../../lib/farmmap/steps.ts';
import { farmerRecordText } from '../../lib/farmmap/seasonMatch.ts';
import { activeLocale, shortDate, useLang, useT, type Key } from '../../lib/i18n.ts';
import { AqBadge, AqButton } from '../aq/aqPrimitives.tsx';
import { DetailSection } from './detailParts.tsx';
import { CropShot, CropTiles } from './CropTiles.tsx';
import { riskOf, searchByForm, type RiceForm } from './tradeApi.ts';
import { useWeight } from './TownOutlook.tsx';
import { MoreRows, StepsStrip } from './uxParts.tsx';

export interface SearchPlace {
  town: string;
  lat: number;
  lon: number;
}

const FOOD_BUSINESS = ['processor', 'restaurant', 'cooperative'];
const produceKey = (p: Produce) => `farmMap.produce.${p}` as Key;
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const day = (iso: string) => shortDate(new Date(`${iso}T00:00:00`));

export const SupplySearch: React.FC<{ place: SearchPlace; onOrders?: () => void }> = ({ place, onOrders }) => {
  const t = useT();
  const my = useLang() === 'my';
  const weight = useWeight();
  const session = activeSession();
  const kind = session?.workspace === 'buyer' ? session.buyer_kind ?? '' : savedBuyerKind() ?? 'cooperative';
  const [produce, setProduce] = useState<Produce>('tomato');
  const [form, setForm] = useState<RiceForm | ''>('');
  const [kg, setKg] = useState(() => (kgStep(kind) === 1 ? 10 : 1000));
  const [by, setBy] = useState(() => inDays(21));
  const [more, setMore] = useState(false);
  const [budget, setBudget] = useState('');
  const [radius, setRadius] = useState(50);
  const [result, setResult] = useState<SupplyResult | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [surplus, setSurplus] = useState<SurplusTown[]>([]);
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const [asked, setAsked] = useState(false);
  const [orders, setOrders] = useState<MyPreorder[] | null>(null);
  useEffect(() => {
    let live = true;
    myPreorders().then((rows) => live && setOrders(rows), () => live && setOrders(null));
    return () => {
      live = false;
    };
  }, [asked]);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);
  const query: SearchQuery = { produce, lat: place.lat, lon: place.lon, kg, budget, radius, by };

  useEffect(() => {
    if (!FOOD_BUSINESS.includes(kind)) return undefined;
    const ac = new AbortController();
    getSurplus(produce, place.lat, place.lon, by).then(
      (rows) => {
        if (!ac.signal.aborted) setSurplus(rows);
      },
      () => {
        if (!ac.signal.aborted) setSurplus([]);
      },
    );
    return () => {
      ac.abort();
    };
  }, [kind, produce, place.lat, place.lon, by]);

  const run = async () => {
    const turn = ++latest.current;
    setError('');
    setFlash('');
    setPicked(new Set());
    setResult(null);
    setLoading(true);
    try {
      const found = await searchByForm(query, form);
      if (turn === latest.current) setResult(found);
    } catch (e) {
      if (turn === latest.current) setError(message(e));
    } finally {
      if (turn === latest.current) setLoading(false);
    }
  };

  const runNow = useRef(run);
  runNow.current = run;
  useEffect(() => {
    void runNow.current();
    return () => {
      latest.current += 1;
    };
  }, [produce, form, place.lat, place.lon]);

  const ask = async () => {
    setError('');
    try {
      await postPreorder({ ...askFarmsBody(query, place.town, [...picked]), ...(produce === 'rice' ? { form } : {}) });
      setFlash(t('farmMap.supply.asked', { n: picked.size }));
      setAsked(true);
      setPicked(new Set());
    } catch (e) {
      setError(message(e));
    }
  };

  const toggle = (id: string) => setPicked((now) => new Set(now.has(id) ? [...now].filter((x) => x !== id) : [...now, id]));
  const reference = result?.reference_price?.mmk_kg;
  const crop = t(produceKey(produce));
  const bought = (orders ?? []).flatMap((order) => order.sales ?? []);
  const chosenKg = pickedKg(result, picked);
  const needsForm = produce === 'rice' && !form;

  return (
    <>
      <div className="aq-shop">
      <DetailSection className="aq-fm-mk-form">
        <p className="aq-fm-mk-subhead">{t('farmMap.supply.title')}</p>
        <div className="aq-fm-group">
          <div className="aq-fm-mk-fields">
            <CropTiles value={produce} onPick={setProduce} />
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
              <span>{t('farmMap.supply.by')}</span>
              <input className="aq-fm-input" type="date" value={by} onChange={(e) => setBy(e.target.value)} />
            </label>
          </div>
        </div>
        <details className="aq-fm-group" open={more} onToggle={(e) => setMore((e.currentTarget as HTMLDetailsElement).open)}>
          <summary>{t('farmMap.supply.more')}</summary>
          <div className="aq-fm-mk-fields">
            <label>
              <span>{t('farmMap.supply.budget')}</span>
              <input className="aq-fm-input" type="number" min={1} inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} />
            </label>
            <label>
              <span>{t('farmMap.supply.radius')}</span>
              <input className="aq-fm-input" type="number" min={1} max={500} inputMode="numeric" value={radius} onChange={(e) => setRadius(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} />
            </label>
          </div>
        </details>
        <AqButton variant="primary" large onClick={() => void run()}><Search size={15} aria-hidden="true" />{t('farmMap.supply.search')}</AqButton>
        {error ? <p className="aq-fm-mk-error" role="alert">{t('farmMap.market.error', { error })}</p> : null}
      </DetailSection>

      <section className="aq-shop-results" aria-label={my ? 'ရရှိနိုင်သော သီးနှံများ' : 'Farms selling now'} aria-busy={loading}>
        {loading ? <p className="aq-fm-mk-quiet" role="status">{my ? 'လယ်ယာများ ရှာနေသည်…' : 'Looking for farms…'}</p> : null}
        {result && !result.groups.length ? (
          <div className="aq-shop-none">
            <CropShot crop={produce} size={96} />
            <p>{t('farmMap.supply.none')}</p>
            {onOrders ? <AqButton variant="secondary" onClick={onOrders}>{my ? 'လိုအပ်ချက် တင်ထားရန်' : 'Post what you need instead'}</AqButton> : null}
          </div>
        ) : null}
        {result?.groups.length ? <p className="aq-fm-mk-quiet">{t('farmMap.supply.pick')}</p> : null}
        <MoreRows rows={result?.groups ?? []}>
          {(groups) => groups.map((g) => (
            <div key={g.town}>
              <h2 className="aq-shop-town"><MapPin size={16} aria-hidden="true" />{t('farmMap.supply.group', { town: g.town, km: g.km, w: weight(g.kg_ready) })}</h2>
              <div className="aq-shop-grid">
                <MoreRows rows={g.listings}>
                  {(rows) => rows.map((r) => {
                    const risk = riskOf(r);
                    const basis = basisText(r, t, activeLocale(), reference);
                    const chosen = picked.has(r.id);
                    return (
                      <label key={r.id} className="aq-fm-supply-row">
                        <CropShot crop={produce} size={88} />
                        <span className="aq-fm-supply-main">
                          <strong className="aq-shop-price">{landedText(r, t, activeLocale())}</strong>
                          <span className="aq-shop-name">{crop}, {weight(r.qty_kg)}</span>
                          <span>{r.farm ?? t('farmMap.buyer.farm')}</span>
                          <span className="aq-shop-date"><CalendarDays size={14} aria-hidden="true" />{t('farmMap.supply.ready', { date: day(r.ready_on) })}</span>
                          {risk.cost_risk === 'possible-overrun' ? <AqBadge tone="warning">{my ? 'ဘတ်ဂျက် ကျော်နိုင်သည်' : 'May exceed budget'}</AqBadge> : r.band ? <AqBadge tone={bandTone(r.band)}>{t(`farmMap.supply.band.${r.band}` as Key)}</AqBadge> : null}
                          {basis ? <span className="aq-fm-mk-quiet">{basis}</span> : null}
                          {risk.overrun_mmk ? <span className="aq-fm-mk-quiet">{my ? `အများဆုံး ${risk.overrun_mmk.toLocaleString(activeLocale())} ကျပ် ပိုနိုင်သည်။ သယ်ယူခသည် ခန့်မှန်းသာ ဖြစ်သည်။` : `Up to ${risk.overrun_mmk.toLocaleString(activeLocale())} MMK over. Transport is an estimate, not a quote.`}</span> : null}
                          {risk.short_kg ? <span className="aq-fm-mk-quiet">{my ? `${weight(risk.short_kg)} လိုသေးသည်` : `${weight(risk.short_kg)} short of your amount`}</span> : null}
                          {r.reliability ? <span className="aq-fm-mk-quiet">{farmerRecordText(r.reliability, t)}</span> : null}
                        </span>
                        <span className="aq-shop-add">
                          <input type="checkbox" checked={chosen} onChange={() => toggle(r.id)} />
                          {chosen ? <Check size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
                          <span>{chosen ? (my ? 'ခြင်းထဲ ထည့်ပြီး' : 'In your basket') : my ? 'ခြင်းထဲ ထည့်ရန်' : 'Add to basket'}</span>
                        </span>
                      </label>
                    );
                  })}
                </MoreRows>
              </div>
            </div>
          ))}
        </MoreRows>
        {result ? <AqButton variant="ghost" onClick={() => void saveSearch(query).then(() => setFlash(t('farmMap.supply.saved')), (e) => setError(message(e)))}>{t('farmMap.supply.save')}</AqButton> : null}
      </section>
      </div>

      {surplus.length ? (
        <DetailSection>
          <p className="aq-fm-mk-subhead">{t('farmMap.supply.surplus')}</p>
          <MoreRows rows={surplus}>
            {(rows) => rows.map((s) => <p key={s.town} className="aq-fm-note">{t('farmMap.supply.surplusRow', { town: s.town, w: weight(s.supply_kg), km: s.km })}</p>)}
          </MoreRows>
        </DetailSection>
      ) : null}

      {orders && !bought.some((sale) => sale.status === 'delivered') ? (
        <StepsStrip title={t('farmMap.steps.buyTitle')} steps={buySteps({ searched: result !== null, asked: asked || orders.length > 0, selected: bought.some((sale) => sale.status === 'selected'), received: false })} />
      ) : null}

      {picked.size ? (
        <div className="aq-basket" role="group" aria-label={my ? 'သင့်ခြင်း' : 'Your basket'}>
          <p>
            <ShoppingBasket size={20} aria-hidden="true" />
            <strong aria-live="polite">{my ? `${weight(kg)} လိုသည်၊ ${weight(chosenKg)} ရွေးပြီး` : `${weight(chosenKg)} chosen of ${weight(kg)}`}</strong>
          </p>
          <progress max={kg} value={Math.min(chosenKg, kg)} aria-label={my ? 'လိုအပ်သောပမာဏ ပြည့်မှု' : 'How much of your amount is covered'} />
          {needsForm ? <p>{my ? 'စပါး သို့မဟုတ် ဆန် ကို အရင်ရွေးပါ' : 'Choose paddy or milled rice first'}</p> : null}
          <AqButton variant="primary" large disabled={needsForm} onClick={() => void ask()}>{t('farmMap.supply.ask', { n: picked.size })}</AqButton>
        </div>
      ) : flash ? (
        <div className="aq-basket">
          <p className="aq-fm-mk-flash" role="status">{flash}</p>
          {asked && onOrders ? <AqButton variant="primary" onClick={onOrders}>{t('farmMap.supply.tabOrders')}</AqButton> : null}
        </div>
      ) : null}
    </>
  );
};
