import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Banknote, Handshake, House, Navigation, RefreshCw, Sprout, Truck } from 'lucide-react';
import type { RouteStop } from '../../lib/farmmap/engine/engineTypes.ts';
import {
  applyToPreorder,
  bookPickup,
  getMyListings,
  getMyOffers,
  getOutlook,
  getPreorders,
  getTrip,
  listingSource,
  postListing,
  sortByDistance,
  withinReach,
  type Channel,
  type Listing,
  type Offer,
  type Outlook,
  type Pickup,
  type Preorder,
  type Produce,
  type Trip,
} from '../../lib/farmmap/market.ts';
import { checkText, getSignals, kgText, readyText, type Signals } from '../../lib/farmmap/marketSignals.ts';
import { markPaid } from '../../lib/farmmap/seasonMatch.ts';
import { latestHealthUpdate } from '../../lib/agroguard.ts';
import { createProducer, loadActiveProducer, myProducers, saveActiveProducer, type Producer } from '../../lib/farmmap/producers.ts';
import { loadOutlook as loadKept, saveOutlook, savedAgo } from '../../lib/farmmap/outlookCache.ts';
import { sellSteps } from '../../lib/farmmap/steps.ts';
import { activeLocale, shortDate, useLang, useT, type Key } from '../../lib/i18n.ts';
import { MYANMAR_DIVISIONS } from '../../lib/myanmarLocations.ts';
import { newId, useFieldQueue } from '../../lib/useFieldQueue.ts';
import { browserStorage } from '../../lib/paddySettingsBoot.ts';
import { RoleTabs } from '../RoleTabs.tsx';
import { AqTabs } from '../aq/aqLayout.tsx';
import { AqButton } from '../aq/aqPrimitives.tsx';
import { DetailSection } from './detailParts.tsx';
import { CropShot, CropTiles } from './CropTiles.tsx';
import { FallbackOptions, SavedHarvests } from './FallbackOptions.tsx';
import { HaulShare } from './HaulShare.tsx';
import { ProducerSetup } from './ProducerSetup.tsx';
import { MarketCue, SeasonLine } from './MarketCue.tsx';
import { CancelSale, FarmerSettlement, RejectedGoods } from './SettlementBox.tsx';
import { SaleCard } from './SaleCard.tsx';
import { tradeOf, type RiceForm } from './tradeApi.ts';
import { leftKg, nextMove, openLots, stepsDone, tradeStatus, type NextMove } from './tradeMath.ts';
import { ProducerSwitch } from './ProducerSwitch.tsx';
import { SeasonMatchFarmer } from './SeasonMatch.tsx';
import { TownOutlook, useWeight } from './TownOutlook.tsx';
import { MoreRows, StepsStrip } from './uxParts.tsx';

const READY_IN_DAYS = 21;
const inDaysIso = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const HARVEST_KG_PRESETS = [100, 500, 1000, 5000] as const;
const HARVEST_DAY_PRESETS = [
  { days: 0, en: 'Today', my: 'ယနေ့' },
  { days: 1, en: 'Tomorrow', my: 'မနက်ဖြန်' },
  { days: 3, en: '+3 days', my: '၃ ရက်အတွင်း' },
  { days: 7, en: '+7 days', my: '၇ ရက်အတွင်း' },
] as const;
const kindKey = (kind: string) => `farmMap.market.kind.${kind}` as Key;
const produceKey = (p: Produce) => `farmMap.produce.${p}` as Key;
const day = (iso: string) => shortDate(new Date(`${iso}T00:00:00`));
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

type View = 'today' | 'harvest' | 'sales';

export interface SellingFarm {
  name: string;
  town: string;
  lat: number;
  lon: number;
  produce: Produce[];
}

const NextMoveCard: React.FC<{ move: NextMove; crop: string; produce: Produce; onGo: (view: View) => void }> = ({ move, crop, produce, onGo }) => {
  const my = useLang() === 'my';
  const words: Record<NextMove['kind'], [title: string, detail: string]> = my
    ? {
        deliver: ['ဝယ်သူက သင့်ကို ရွေးလိုက်ပါပြီ', 'သယ်ယူရေး စီစဉ်ပါ။'],
        answer: ['သင့်အဖြေ လိုသော အရောင်း ရှိသည်', 'ဖွင့်ပြီး ဆုံးဖြတ်ပါ။'],
        owed: [`သင် ရရန် ${move.kind === 'owed' ? move.mmk.toLocaleString(activeLocale()) : ''} MMK ကျန်သည်`, 'ဝယ်သူ ပေးချေပြီးလျှင် မှတ်တမ်းတင်ပါ။'],
        harvest: [`ရောင်းမည့် ${crop} ထည့်ပါ`, 'သင် ခွင့်မပြုမချင်း ဝယ်သူများ မမြင်ရပါ။'],
        offer: [`${crop} လိုချင်သော ဝယ်သူ ${move.kind === 'offer' ? move.count.toLocaleString(activeLocale()) : ''} ဦး ရှိသည်`, 'အောက်တွင် တစ်ဦးရွေးပြီး ကမ်းလှမ်းပါ။'],
        wait: ['ဝယ်သူ၏ အဖြေကို စောင့်နေသည်', 'ယခု လုပ်ရန် မလိုပါ။'],
        idle: [`${crop} လိုချင်သော ဝယ်သူအသစ် မရှိသေးပါ`, 'သင့်သီးနှံစာရင်းကို သိမ်းထားပြီးပါပြီ။'],
      }
    : {
        deliver: ['A buyer chose your harvest', 'Arrange the transport.'],
        answer: ['A sale needs your answer', 'Open it to see what to check.'],
        owed: [`You are owed ${move.kind === 'owed' ? move.mmk.toLocaleString(activeLocale()) : ''} MMK`, 'Record the payment when the buyer pays.'],
        harvest: [`Add the ${crop.toLowerCase()} you want to sell`, 'Buyers cannot see it until you allow it.'],
        offer: [move.kind === 'offer' && move.count === 1 ? `1 buyer wants ${crop.toLowerCase()}` : `${move.kind === 'offer' ? move.count.toLocaleString(activeLocale()) : ''} buyers want ${crop.toLowerCase()}`, 'Pick one below and offer your harvest.'],
        wait: ['Waiting for the buyer to answer', 'You have nothing to do now.'],
        idle: [`No new buyer for ${crop.toLowerCase()} in this list`, 'Your harvest stays saved.'],
      };
  const go: [View, string] | null = move.kind === 'harvest' ? ['harvest', my ? 'သီးနှံ ထည့်ရန်' : 'Add harvest'] : move.kind === 'deliver' || move.kind === 'answer' || move.kind === 'owed' ? ['sales', my ? 'အရောင်း ကြည့်ရန်' : 'Open the sale'] : null;
  const [title, detail] = words[move.kind];
  return (
    <section className="aq-next" data-next={move.kind} aria-label={my ? 'နောက်လုပ်ရန်' : 'What to do next'}>
      <div>
        <h2>{title}</h2>
        <p>{detail}</p>
      </div>
      <CropShot crop={produce} size={88} />
      {go ? <AqButton variant="primary" large onClick={() => onGo(go[0])}>{go[1]}</AqButton> : null}
    </section>
  );
};

export const MarketPanel: React.FC<{ farm: SellingFarm; onClose?: () => void; onDirections: (from: RouteStop, to: RouteStop) => void }> = ({ farm, onClose, onDirections }) => {
  const t = useT();
  const lang = useLang();
  const weight = useWeight();
  const [ask, setAsk] = useState('');
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const choices = farm.produce;
  const [produce, setProduce] = useState<Produce>(choices[0]);
  const [form, setForm] = useState<RiceForm | ''>('');
  const [amount, setAmount] = useState('');
  const [town, setTown] = useState('');
  const [ready, setReady] = useState(() => new Date(Date.now() + READY_IN_DAYS * 86400000).toISOString().slice(0, 10));
  const [lotId, setLotId] = useState('');
  const [channel, setChannel] = useState<Channel>('bulk');
  const [outlook, setOutlook] = useState<Outlook | null>(null);
  const [buyers, setBuyers] = useState<Preorder[] | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [lots, setLots] = useState<Listing[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [pickup, setPickup] = useState<{ pickup: Pickup; trip: Trip | null; row: Offer } | null>(null);
  const [flash, setFlash] = useState('');
  const [signals, setSignals] = useState<Signals | null>(null);
  const [producers, setProducers] = useState<Producer[]>([]);
  const [activeId, setActiveId] = useState<string | null>(() => loadActiveProducer(browserStorage()));
  const [setup, setSetup] = useState(false);
  const [view, setView] = useState<View>('today');
  const [loaded, setLoaded] = useState({ offers: false, lots: false, producers: false });
  const queue = useFieldQueue();

  const producer = producers.find(p => p.id === activeId);
  const source = listingSource(producer, town, amount);
  const sellable = openLots(lots, produce, activeId);
  const listing = sellable.find((lot) => lot.id === lotId) ?? sellable[0] ?? null;
  const canSave = source && ready && (produce !== 'rice' || form) && (!ask || (Number.isFinite(Number(ask)) && Number(ask) > 0));
  const lat = producer?.lat ?? farm.lat;
  const lon = producer?.lon ?? farm.lon;
  const latestOutlook = useRef(0);
  const place = farm.town || town;
  const loadOutlook = useCallback(() => {
    if (!place) return;
    const mine = ++latestOutlook.current;
    getOutlook(place, produce, ready).then(
      (o) => {
        if (mine !== latestOutlook.current) return;
        setOutlook(o);
        setSavedAt(null);
        saveOutlook(browserStorage(), place, produce, o);
      },
      (e) => {
        if (mine !== latestOutlook.current) return;
        const kept = loadKept(browserStorage(), place, produce);
        if (kept) {
          setOutlook(kept.outlook);
          setSavedAt(kept.savedAt);
        } else setError(message(e));
      },
    );
  }, [place, produce, ready]);
  const loadBuyers = useCallback(() => {
    setBuyers(null);
    let live = true;
    getPreorders(produce, channel, lat, lon).then((rows) => {
      if (live) setBuyers(sortByDistance(withinReach(rows, channel)));
    }, (e) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, [produce, channel, lat, lon]);
  const loadOffers = useCallback(() => {
    getMyOffers().then((rows) => { setOffers(rows); setLoaded((v) => ({ ...v, offers: true })); }, (e) => setError(message(e)));
  }, []);
  const loadLots = useCallback(() => {
    getMyListings().then((rows) => { setLots(rows); setLoaded((v) => ({ ...v, lots: true })); }, (e) => setError(message(e)));
  }, []);
  const loadProducers = useCallback(() => {
    myProducers().then(
      (rows) => {
        setProducers(rows);
        setLoaded((v) => ({ ...v, producers: true }));
        setActiveId((current) => current ?? (rows.length === 1 ? rows[0].id : null));
      },
      (e) => setError(message(e)),
    );
  }, []);

  useEffect(loadOutlook, [loadOutlook]);
  useEffect(loadBuyers, [loadBuyers]);
  useEffect(loadOffers, [loadOffers]);
  useEffect(loadLots, [loadLots]);
  useEffect(loadProducers, [loadProducers]);
  useEffect(() => {
    setAmount('');
    setSignals(null);
    setFlash('');
    if (!activeId) {
      return undefined;
    }
    let live = true;
    latestHealthUpdate()
      .catch(() => null)
      .then((h) => getSignals(activeId, produce, h?.detection?.severity))
      .then((s) => {
        if (!live) return;
        setSignals(s);
      }, () => {
        if (live) setSignals(null);
      });
    return () => {
      live = false;
    };
  }, [activeId, produce]);

  const pickProducer = (id: string) => {
    setTown('');
    setActiveId(id);
    saveActiveProducer(browserStorage(), id);
  };

  const save = async () => {
    if (!source || !canSave) return;
    setBusy('save');
    setError('');
    try {
      const made = await postListing({ ...source, produce, ready_on: ready, ...(ask ? { ask_mmk_kg: Number(ask) } : {}), ...(produce === 'rice' ? { form } : {}) } as Parameters<typeof postListing>[0]);
      setLotId(made.id);
      setLots((rows) => [made, ...rows.filter((row) => row.id !== made.id)]);
      setFlash(checkText(made.check, source.qty_kg, t, weight) ?? t('farmMap.market.saved'));
      loadOutlook();
      loadLots();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  };

  const offer = async (order: Preorder) => {
    if (!listing) {
      setFlash(t('farmMap.market.needListing'));
      return;
    }
    setBusy(order.id);
    try {
      await applyToPreorder(order.id, listing.id, Math.min(leftKg(listing), order.qty_kg));
      setFlash(t('farmMap.market.offered'));
      loadOffers();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  };

  const book = async (row: Offer) => {
    setBusy(row.id);
    try {
      const booked = row.pickup ?? (await bookPickup(row.id));
      setPickup({ pickup: booked, trip: await getTrip(row.id).catch(() => null), row });
      loadOffers();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  };

  if (pickup) return <HaulShare pickup={pickup.pickup} trip={pickup.trip} produce={pickup.row.produce} buyer={pickup.row.buyer_name ?? t(kindKey(pickup.row.buyer_kind))} onBack={() => setPickup(null)} />;
  if (setup) {
    return (
      <ProducerSetup
        assisted={false}
        point={null}
        by=""
        onCancel={() => setSetup(false)}
        onJoined={(profile) => { pickProducer(profile.id); loadProducers(); setSetup(false); }}
        onQueue={(draft) => queue.add({ id: newId(), kind: 'producer', queuedAt: new Date().toISOString(), body: draft })}
        onFinish={async (draft, pin) => {
          const created = await createProducer(draft, pin ? { pin } : {});
          pickProducer(created.id);
          loadProducers();
          setSetup(false);
          setFlash(t('farmMap.producer.saved'));
        }}
      />
    );
  }

  const offered = new Set(offers.map((o) => o.preorder_id));
  const my = lang === 'my';
  const crop = t(produceKey(produce));
  const move = loaded.offers && loaded.lots && buyers ? nextMove({ offers: offers.map(tradeOf), lots: sellable.length, buyers: buyers.filter((order) => !offered.has(order.id)).length }) : null;
  const notices = (
    <>
        {flash ? <p className="aq-fm-mk-flash" role="status">{flash}</p> : null}
        {error ? (
          <p className="aq-fm-mk-error" role="alert">
            {t('farmMap.market.error', { error })}
            <button type="button" className="aq-link" onClick={() => { setError(''); loadOutlook(); loadBuyers(); loadOffers(); loadLots(); loadProducers(); }}><RefreshCw size={12} aria-hidden="true" /> {t('farmMap.market.retry')}</button>
          </p>
        ) : null}
    </>
  );
  const identity = (
    <>
      {onClose ? (
        <DetailSection className="is-head">
          <div className="aq-fm-mk-head">
            <button type="button" className="aq-icon-btn" aria-label={t('farmMap.market.back')} onClick={onClose}><ArrowLeft size={16} aria-hidden="true" /></button>
            <div>
              <h2 className="aq-title">{t('farmMap.market.title')}</h2>
              <p className="aq-meta">{t('fieldLab.example')} · {[farm.name, farm.town].filter(Boolean).join(', ')}</p>
            </div>
          </div>
        </DetailSection>
      ) : null}

      {loaded.producers ? <ProducerSwitch producers={producers} activeId={activeId} onPick={pickProducer} onSetup={() => setSetup(true)} onChanged={loadProducers} /> : null}
      {!onClose && farm.town ? <p className="aq-meta">{my ? 'ရောင်းမည့်နေရာ' : 'Selling from'}: {farm.town}</p> : null}

      {producer && !producer.township?.trim() && (
        <label>
          {t('farmMap.producer.where')}
          <select className="aq-fm-select" value={town} onChange={(e) => setTown(e.target.value)}>
            <option value="">{lang === 'my' ? 'မြို့နယ် ရွေးပါ…' : 'Select Myanmar township…'}</option>
            {MYANMAR_DIVISIONS.map((div) => (
              <optgroup key={div.id} label={lang === 'my' ? `${div.my} (${div.name})` : div.name}>
                {div.townships.map((twp) => (
                  <option key={twp.id} value={twp.name}>
                    {lang === 'my' ? `${twp.my} (${twp.name})` : twp.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
    </>
  );
  const paid = offers.some((o) => stepsDone(tradeOf(o)) === 3);
  const progress = loaded.offers && loaded.lots && !paid ? (
    <StepsStrip
      title={t('farmMap.steps.sellTitle')}
      steps={sellSteps({ profile: activeId !== null, listed: lots.length > 0 || offers.length > 0, offered: offers.length > 0, chosen: offers.some((o) => tradeStatus(o.status) === 'chosen'), delivered: offers.some((o) => o.status === 'delivered'), paid })}
    />
  ) : null;
  const needs = (
    <>
      {outlook ? <TownOutlook outlook={outlook} produceWord={t(produceKey(produce))} onAdvice={(a) => (a.id === 'presell-bulk' || a.id === 'reach-processors') && setChannel('bulk')} /> : place ? <DetailSection className="is-loading"><span className="aq-fm-spin" aria-hidden="true" /></DetailSection> : null}

      {savedAt ? <DetailSection><p className="aq-fm-mk-quiet" role="status">{t('farmMap.offline.saved', { time: savedAgo(savedAt, Date.now(), lang) })}</p></DetailSection> : null}

      {outlook?.market_open === false ? <DetailSection><p className="aq-fm-mk-quiet">{t('farmMap.signals.comingSoon')}</p></DetailSection> : null}
    </>
  );
  const harvestForm = (
      <DetailSection className="aq-fm-mk-form">
        <p className="aq-fm-mk-subhead">{t('farmMap.market.harvestTitle')}</p>
        <div className="aq-fm-group">
        <div className="aq-fm-mk-fields">
          <CropTiles value={produce} crops={choices} onPick={setProduce} />
          {produce === 'rice' ? (
            <label>
              <span>{lang === 'my' ? 'စပါး သို့မဟုတ် ဆန်' : 'Paddy or milled rice'}</span>
              <select className="aq-fm-select" value={form} onChange={(e) => setForm(e.target.value as RiceForm | '')}>
                <option value="">{lang === 'my' ? 'ရွေးပါ…' : 'Choose…'}</option>
                <option value="paddy">{lang === 'my' ? 'စပါး (အခွံပါ)' : 'Paddy (with husk)'}</option>
                <option value="milled">{lang === 'my' ? 'ဆန် (ကြိတ်ပြီး)' : 'Milled rice'}</option>
              </select>
            </label>
          ) : null}
          <label>
            <span>{t('farmMap.market.kg')}</span>
            <input className="aq-fm-input" type="number" min={1} step="any" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <span className="flex flex-wrap gap-1.5 mt-1">
              {HARVEST_KG_PRESETS.map((kg) => (
                <button
                  key={kg}
                  type="button"
                  className="ops-btn text-[12px] py-1 px-2"
                  onClick={() => setAmount(String(kg))}
                >
                  {kg >= 1000 ? `${kg / 1000} t` : `${kg} kg`}
                </button>
              ))}
            </span>
          </label>
          <label>
            <span>{t('farmMap.market.ready')}</span>
            <input className="aq-fm-input" type="date" value={ready} onChange={(e) => setReady(e.target.value)} />
            <span className="flex flex-wrap gap-1.5 mt-1">
              {HARVEST_DAY_PRESETS.map((preset) => (
                <button
                  key={preset.days}
                  type="button"
                  className="ops-btn text-[12px] py-1 px-2"
                  onClick={() => setReady(inDaysIso(preset.days))}
                >
                  {lang === 'my' ? preset.my : preset.en}
                </button>
              ))}
            </span>
          </label>
        </div>
        </div>
        <details className="aq-fm-group">
          <summary>{t('farmMap.supply.more')}</summary>
          <label className="aq-fm-pr-field">
            <span>{t('farmMap.market.ask')}</span>
            <input className="aq-fm-input" type="number" min={1} inputMode="numeric" value={ask} onChange={(e) => setAsk(e.target.value)} />
          </label>
        </details>
        {signals && readyText(signals.ready_on, t, activeLocale()) ? <p className="aq-fm-mk-quiet">{readyText(signals.ready_on, t, activeLocale())}</p> : null}
        {signals && kgText(signals.expected_kg, t, weight) ? <p className="aq-fm-mk-quiet">{kgText(signals.expected_kg, t, weight)}</p> : null}
        {signals?.grade.advice ? <p className="aq-fm-mk-hint">{lang === 'my' ? 'ရွက်နာလက္ခဏာ တွေ့ရှိထားသည်။ မရောင်းမီ သီးနှံအရည်အသွေးကို စစ်ဆေးပါ။ အဆင့် မသတ်မှတ်ရသေးပါ။' : 'A leaf problem was seen. Have the harvest inspected before you sell. No grade has been set.'}</p> : null}
        <AqButton variant={listing ? 'secondary' : 'primary'} large disabled={busy === 'save' || !canSave} onClick={() => void save()}>{t('farmMap.market.save')}</AqButton>
        {onClose ? notices : null}
      </DetailSection>
  );
  const harvests = (
      <SavedHarvests lots={lots.filter((lot) => (lot.producer_id ?? null) === activeId && leftKg(lot) > 0)} onChanged={() => { loadOutlook(); loadLots(); }} />
  );
  const requests = (
      <DetailSection>
        {sellable.length > 1 ? (
          <label className="aq-fm-pr-field"><span>{lang === 'my' ? 'ကမ်းလှမ်းမည့် သီးနှံ' : 'Harvest to offer'}</span>
            <select className="aq-fm-select" value={listing?.id} onChange={(e) => setLotId(e.target.value)}>
              {sellable.map((lot) => <option key={lot.id} value={lot.id}>{weight(leftKg(lot))}, {day(lot.ready_on)}</option>)}
            </select>
          </label>
        ) : null}
        <AqTabs<Channel> value={channel} label={t('farmMap.market.buyersTitle', { produce: t(produceKey(produce)) })} onChange={setChannel} items={[{ value: 'direct', label: t('farmMap.market.direct') }, { value: 'bulk', label: t('farmMap.market.bulk') }]} />
        {buyers === null ? <p className="aq-fm-mk-quiet">…</p> : null}
        {buyers && buyers.length === 0 ? <p className="aq-fm-mk-quiet">{t(channel === 'bulk' ? 'farmMap.market.emptyBulk' : 'farmMap.market.emptyDirect')}</p> : null}
        {buyers ? <MoreRows rows={buyers}>{(shown) => shown.map((order) => (
          <div key={order.id} className="aq-fm-mk-buyer">
            {onClose ? null : <CropShot crop={order.produce} size={64} />}
            <div className="aq-fm-mk-buyer-main">
              <span className="aq-fm-mk-buyer-kind">{t(kindKey(order.buyer_kind))}</span>
              <span>{t('farmMap.market.needs', { w: weight(order.qty_kg), date: day(order.needed_by) })}</span>
              <strong className="aq-fm-mk-price">{order.price_offer_mmk_kg ? t('farmMap.market.offerPrice', { price: order.price_offer_mmk_kg.toLocaleString(activeLocale()) }) : t('farmMap.market.noOfferPrice')}</strong>
              <span className="aq-fm-mk-quiet">
                {order.km !== undefined ? t('farmMap.market.away', { km: order.km }) : order.town}
                {order.demo ? `, ${t('farmMap.market.demo')}` : ''}
              </span>
            </div>
            <AqButton variant={offered.has(order.id) ? 'ghost' : onClose ? 'secondary' : 'primary'} disabled={offered.has(order.id) || busy === order.id} onClick={() => void offer(order)}>
              <Handshake size={14} aria-hidden="true" />
              {offered.has(order.id) ? t('farmMap.market.offered') : t('farmMap.market.offer')}
            </AqButton>
          </div>
        ))}</MoreRows> : null}
      </DetailSection>
  );
  const cue = activeId ? <MarketCue producerId={activeId} /> : null;
  const seasonLine = activeId ? <SeasonLine producerId={activeId} /> : null;
  const seasonOrders = <SeasonMatchFarmer producer={producer ?? null} />;
  const sales = offers.length ? (
        <DetailSection>
        <p className="aq-fm-mk-subhead">{t('farmMap.market.offersTitle')}</p>
        <MoreRows rows={offers}>{(shown) => shown.map((row) => {
          const buyer = row.buyer_name ?? t(kindKey(row.buyer_kind));
          const trade = tradeOf(row);
          const chosen = tradeStatus(trade.status) === 'chosen';
          const unpriced = trade.settlement ? trade.settlement.outstanding_mmk === null : true;
          return (
            <SaleCard key={row.id} side="farmer" name={buyer} produce={row.produce} sale={{ ...trade, goods_price_mmk_kg: row.goods_price_mmk_kg }} km={row.buyer_km}>
              {row.status === 'selected' ? (
                <div className="aq-fm-mk-offer-actions">
                  <AqButton variant={row.pickup ? 'secondary' : 'primary'} disabled={busy === row.id} onClick={() => void book(row)}><Truck size={16} aria-hidden="true" />{row.pickup ? (my ? 'သယ်ယူရေး ကြည့်ရန်' : 'See transport') : (my ? 'သယ်ယူရေး စီစဉ်ရန်' : 'Arrange transport')}</AqButton>
                  {producer && row.buyer_lat !== undefined && row.buyer_lon !== undefined ? <AqButton onClick={() => onDirections({ id: producer.id, label: producer.name, lat: producer.lat, lon: producer.lon }, { id: row.preorder_id, label: buyer, lat: row.buyer_lat as number, lon: row.buyer_lon as number })}>
                    <Navigation size={16} aria-hidden="true" />{t('farmMap.market.directions')}
                  </AqButton> : null}
                </div>
              ) : null}
              <RejectedGoods offerId={row.id} row={trade} onChanged={loadOffers} />
              {chosen && trade.settlement ? <FarmerSettlement offerId={row.id} value={trade.settlement} onChanged={loadOffers} /> : null}
              {row.paid_on ? <p className="aq-fm-mk-quiet">{t('farmMap.season.paidOn', { date: day(row.paid_on) })}</p> : row.status === 'delivered' && unpriced ? <AqButton onClick={() => void markPaid(row.id).then(loadOffers, (e) => setError(message(e)))}>{t('farmMap.season.paid')}</AqButton> : null}
              {row.status === 'selected' ? <CancelSale offerId={row.id} onChanged={loadOffers} /> : null}
            </SaleCard>
          );
        })}</MoreRows>
      </DetailSection>
  ) : null;

  if (onClose) {
    return (
      <div className="aq-fm-mk" data-ui-panel="market">
        {identity}
        {progress}
        {cue}
        {needs}
        {harvestForm}
        {harvests}
        {requests}
        <FallbackOptions />
        {seasonLine}
        {seasonOrders}
        {sales}
      </div>
    );
  }

  return (
    <div className="aq-fm-mk" data-ui-panel="market">
      <RoleTabs<View>
        label={my ? 'ရောင်းချမှု မီနူး' : 'Selling sections'}
        value={view}
        onChange={setView}
        items={[
          { value: 'today', label: my ? 'ယနေ့' : 'Today', icon: House },
          { value: 'harvest', label: my ? 'ကျွန်ုပ်၏ သီးနှံ' : 'My harvest', icon: Sprout },
          { value: 'sales', label: my ? 'အရောင်းများ' : 'Sales', icon: Banknote },
        ]}
      />
      {flash || error ? <div className="aq-proc-say">{notices}</div> : null}
      {identity}
      {view === 'today' ? (
        <>
          {move ? <NextMoveCard move={move} crop={crop} produce={produce} onGo={setView} /> : null}
          {choices.length > 1 ? <CropTiles value={produce} crops={choices} onPick={setProduce} /> : null}
          {requests}
          {cue}
          {needs}
        </>
      ) : null}
      {view === 'harvest' ? (
        <>
          {harvests}
          {harvestForm}
          <FallbackOptions />
          {seasonLine}
        </>
      ) : null}
      {view === 'sales' ? (
        <>
          {progress}
          {sales ?? <p className="aq-fm-mk-quiet">{my ? 'အရောင်း မရှိသေးပါ။ ဝယ်သူထံ ကမ်းလှမ်းပြီးလျှင် ဤနေရာတွင် ပေါ်လာမည်။' : 'No sales yet. After you offer your harvest to a buyer, it shows here.'}</p>}
          <details className="aq-fm-group"><summary>{my ? 'နောက်ရာသီအတွက် ကြိုစီစဉ်ရန်' : 'Plan ahead for next season'}</summary>{seasonOrders}</details>
        </>
      ) : null}
    </div>
  );
};
