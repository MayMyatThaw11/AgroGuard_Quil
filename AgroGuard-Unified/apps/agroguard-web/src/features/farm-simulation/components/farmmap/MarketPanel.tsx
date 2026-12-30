import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Handshake, Navigation, RefreshCw, Truck } from 'lucide-react';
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
import { activeLocale, useLang, useT, type Key } from '../../lib/i18n.ts';
import { MYANMAR_DIVISIONS } from '../../lib/myanmarLocations.ts';
import { newId, useFieldQueue } from '../../lib/useFieldQueue.ts';
import { browserStorage } from '../../lib/paddySettingsBoot.ts';
import { AqTabs } from '../aq/aqLayout.tsx';
import { AqButton } from '../aq/aqPrimitives.tsx';
import { DetailSection } from './detailParts.tsx';
import { FallbackOptions } from './FallbackOptions.tsx';
import { HaulShare } from './HaulShare.tsx';
import { ProducerSetup } from './ProducerSetup.tsx';
import { MarketCue, SeasonLine } from './MarketCue.tsx';
import { CancelSale, FarmerSettlement, RejectedGoods } from './SettlementBox.tsx';
import { tradeOf, type RiceForm } from './tradeApi.ts';
import { tradeStatus } from './tradeMath.ts';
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
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short' });
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export interface SellingFarm {
  name: string;
  town: string;
  lat: number;
  lon: number;
  produce: Produce[];
}

export const MarketPanel: React.FC<{ farm: SellingFarm; onClose?: () => void; onDirections: (from: RouteStop, to: RouteStop) => void }> = ({ farm, onClose, onDirections }) => {
  const t = useT();
  const lang = useLang();
  const weight = useWeight();
  const [ask, setAsk] = useState('');
  const [visible, setVisible] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const choices = farm.produce;
  const [produce, setProduce] = useState<Produce>(choices[0]);
  const [form, setForm] = useState<RiceForm | ''>('');
  const [amount, setAmount] = useState('');
  const [town, setTown] = useState('');
  const [ready, setReady] = useState(() => new Date(Date.now() + READY_IN_DAYS * 86400000).toISOString().slice(0, 10));
  const [listing, setListing] = useState<Listing | null>(null);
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
  const queue = useFieldQueue();

  const producer = producers.find(p => p.id === activeId);
  const source = listingSource(producer, town, amount);
  const harvested = ready <= new Date().toISOString().slice(0, 10);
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
    getMyOffers().then(setOffers, (e) => setError(message(e)));
  }, []);
  const loadLots = useCallback(() => {
    getMyListings().then(setLots, (e) => setError(message(e)));
  }, []);
  const loadProducers = useCallback(() => {
    myProducers().then(
      (rows) => {
        setProducers(rows);
        setActiveId((current) => current ?? (rows.length === 1 ? rows[0].id : null));
      },
      () => setProducers([]),
    );
  }, []);

  useEffect(loadOutlook, [loadOutlook]);
  useEffect(loadBuyers, [loadBuyers]);
  useEffect(loadOffers, [loadOffers]);
  useEffect(loadLots, [loadLots]);
  useEffect(loadProducers, [loadProducers]);
  useEffect(() => {
    setListing(null);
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
      const made = await postListing({ ...source, produce, ready_on: ready, ...(ask ? { ask_mmk_kg: Number(ask) } : {}), visible_to_buyers: visible && harvested, ...(produce === 'rice' ? { form } : {}) } as Parameters<typeof postListing>[0]);
      setListing(made);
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
      await applyToPreorder(order.id, listing.id, Math.min(listing.qty_kg, order.qty_kg));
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
  return (
    <div className="aq-fm-mk" data-ui-panel="market">
      <DetailSection className="is-head">
        <div className="aq-fm-mk-head">
          {onClose ? <button type="button" className="aq-icon-btn" aria-label={t('farmMap.market.back')} onClick={onClose}><ArrowLeft size={16} aria-hidden="true" /></button> : null}
          <div>
            {onClose ? <h2 className="aq-title">{t('farmMap.market.title')}</h2> : null}
            <p className="aq-meta">{onClose ? `${t('fieldLab.example')} · ` : ''}{[farm.name, farm.town].filter(Boolean).join(', ')}</p>
          </div>
        </div>
      </DetailSection>

      <ProducerSwitch producers={producers} activeId={activeId} onPick={pickProducer} onSetup={() => setSetup(true)} onChanged={loadProducers} />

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
      <StepsStrip
        title={t('farmMap.steps.sellTitle')}
        steps={sellSteps({ profile: activeId !== null, listed: listing !== null || offers.length > 0, offered: offers.length > 0, delivered: offers.some((o) => o.status === 'delivered'), paid: offers.some((o) => Boolean(o.paid_on)) })}
      />

      {activeId ? <MarketCue producerId={activeId} /> : null}

      {outlook ? <TownOutlook outlook={outlook} produceWord={t(produceKey(produce))} onAdvice={(a) => (a.id === 'presell-bulk' || a.id === 'reach-processors') && setChannel('bulk')} /> : place ? <DetailSection className="is-loading"><span className="aq-fm-spin" aria-hidden="true" /></DetailSection> : null}

      {savedAt ? <DetailSection><p className="aq-fm-mk-quiet" role="status">{t('farmMap.offline.saved', { time: savedAgo(savedAt, Date.now(), lang) })}</p></DetailSection> : null}

      {outlook?.market_open === false ? <DetailSection><p className="aq-fm-mk-quiet">{t('farmMap.signals.comingSoon')}</p></DetailSection> : null}

      <DetailSection className="aq-fm-mk-form">
        <p className="aq-fm-mk-subhead">{t('farmMap.market.harvestTitle')}</p>
        <div className="aq-fm-group">
        <div className="aq-fm-mk-fields">
          <label>
            <span>{t('farmMap.market.produce')}</span>
            <select className="aq-fm-select" value={produce} onChange={(e) => setProduce(e.target.value as Produce)}>
              {choices.map((p) => <option key={p} value={p}>{t(produceKey(p))}</option>)}
            </select>
          </label>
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
          <label className="aq-fm-ss-check"><input type="checkbox" checked={visible && harvested} disabled={!harvested} onChange={(e) => setVisible(e.target.checked)} /> {t('farmMap.market.visible')}</label>
          {!harvested ? <p className="aq-fm-mk-quiet">{lang === 'my' ? 'မရိတ်သိမ်းရသေးပါ။ ရိတ်ပြီးမှ ဝယ်သူများကို ပြနိုင်သည်။' : 'Not harvested yet. You can show it to buyers once it is harvested.'}</p> : null}
        </details>
        {signals && readyText(signals.ready_on, t, activeLocale()) ? <p className="aq-fm-mk-quiet">{readyText(signals.ready_on, t, activeLocale())}</p> : null}
        {signals && kgText(signals.expected_kg, t, weight) ? <p className="aq-fm-mk-quiet">{kgText(signals.expected_kg, t, weight)}</p> : null}
        {signals?.grade.advice ? <p className="aq-fm-mk-hint">{lang === 'my' ? 'ရွက်နာလက္ခဏာ တွေ့ရှိထားသည်။ မရောင်းမီ သီးနှံအရည်အသွေးကို စစ်ဆေးပါ။ အဆင့် မသတ်မှတ်ရသေးပါ။' : 'A leaf problem was seen. Have the harvest inspected before you sell. No grade has been set.'}</p> : null}
        {!listing ? <p className="aq-fm-mk-quiet">{t('farmMap.market.harvestHint')}</p> : null}
        <AqButton variant={listing ? 'secondary' : 'primary'} large disabled={busy === 'save' || !canSave} onClick={() => void save()}>{t('farmMap.market.save')}</AqButton>
        {flash ? <p className="aq-fm-mk-flash" role="status">{flash}</p> : null}
        {error ? (
          <p className="aq-fm-mk-error" role="alert">
            {t('farmMap.market.error', { error })}
            <button type="button" className="aq-link" onClick={() => { setError(''); loadOutlook(); loadBuyers(); loadOffers(); }}><RefreshCw size={12} aria-hidden="true" /> {t('farmMap.market.retry')}</button>
          </p>
        ) : null}
      </DetailSection>

      <DetailSection>
        <AqTabs<Channel> value={channel} label={t('farmMap.market.buyersTitle', { produce: t(produceKey(produce)) })} onChange={setChannel} items={[{ value: 'direct', label: t('farmMap.market.direct') }, { value: 'bulk', label: t('farmMap.market.bulk') }]} />
        {buyers === null ? <p className="aq-fm-mk-quiet">…</p> : null}
        {buyers && buyers.length === 0 ? <p className="aq-fm-mk-quiet">{t(channel === 'bulk' ? 'farmMap.market.emptyBulk' : 'farmMap.market.emptyDirect')}</p> : null}
        {buyers ? <MoreRows rows={buyers}>{(shown) => shown.map((order) => (
          <div key={order.id} className="aq-fm-mk-buyer">
            <div className="aq-fm-mk-buyer-main">
              <span className="aq-fm-mk-buyer-kind">{t(kindKey(order.buyer_kind))}</span>
              <span>{t('farmMap.market.needs', { w: weight(order.qty_kg), date: day(order.needed_by) })}</span>
              <span className="aq-fm-mk-quiet">
                {order.km !== undefined ? t('farmMap.market.away', { km: order.km }) : order.town}
                {', '}
                {order.price_offer_mmk_kg ? t('farmMap.market.offerPrice', { price: order.price_offer_mmk_kg.toLocaleString(activeLocale()) }) : t('farmMap.market.noOfferPrice')}
                {order.demo ? `, ${t('farmMap.market.demo')}` : ''}
              </span>
            </div>
            <AqButton variant={offered.has(order.id) ? 'ghost' : 'secondary'} disabled={offered.has(order.id) || busy === order.id} onClick={() => void offer(order)}>
              <Handshake size={14} aria-hidden="true" />
              {offered.has(order.id) ? t('farmMap.market.offered') : t('farmMap.market.offer')}
            </AqButton>
          </div>
        ))}</MoreRows> : null}
      </DetailSection>

      <FallbackOptions listingId={listing?.id ?? offers.map(tradeOf).find((o) => tradeStatus(o.status) === 'closed')?.listing_id ?? lots.find((x) => x.produce === produce && (x.producer_id ?? null) === activeId)?.id ?? null} shown={lots.filter((x) => x.shared)} onShared={() => { loadOutlook(); loadLots(); }} />

      {activeId ? <SeasonLine producerId={activeId} /> : null}

      <SeasonMatchFarmer producer={producers.find((p) => p.id === activeId) ?? null} />

      {offers.length ? (
        <DetailSection>
          <p className="aq-fm-mk-subhead">{t('farmMap.market.offersTitle')}</p>
          <MoreRows rows={offers}>{(shown) => shown.map((row) => {
            const buyer = row.buyer_name ?? t(kindKey(row.buyer_kind));
            const trade = tradeOf(row);
            const phase = tradeStatus(trade.status);
            const chosen = phase === 'chosen';
            return (
              <div key={row.id} className={`aq-fm-mk-offer ${chosen ? 'is-selected' : ''}`}>
                <p>{phase === 'closed' ? (lang === 'my' ? `${buyer} နှင့် ရောင်းချမှု ရပ်ဆိုင်းသွားသည်။ ကုန်သည် သင့်ထံ ပြန်ရောက်သည်။` : `The sale to ${buyer} ended. The goods are yours to sell again.`) : row.status === 'delivered' ? t('farmMap.market.deliveredRow', { buyer }) : chosen ? t('farmMap.market.selected', { buyer }) : t('farmMap.market.waiting', { buyer })}</p>
                <p className="aq-fm-mk-quiet">{weight(row.qty_kg)}, {t('farmMap.market.away', { km: row.buyer_km })}</p>
                {row.status === 'delivered' ? (
                  row.paid_on ? <p className="aq-fm-mk-quiet">{t('farmMap.season.paidOn', { date: day(row.paid_on) })}</p> : <AqButton onClick={() => void markPaid(row.id).then(loadOffers, (e) => setError(message(e)))}>{t('farmMap.season.paid')}</AqButton>
                ) : null}
                {trade.cancel_reason ? <p className="aq-fm-mk-quiet">{trade.cancel_reason}</p> : null}
                {trade.settlement ? <FarmerSettlement offerId={row.id} value={trade.settlement} onChanged={loadOffers} /> : null}
                <RejectedGoods offerId={row.id} row={trade} onChanged={loadOffers} />
                {trade.status === 'selected' ? <CancelSale offerId={row.id} onChanged={loadOffers} /> : null}
                {chosen && row.buyer_lat !== undefined && row.buyer_lon !== undefined ? (
                  <div className="aq-fm-mk-offer-actions">
                    {row.status === 'selected' && producer ? <AqButton variant="primary" onClick={() => onDirections({ id: producer.id, label: producer.name, lat: producer.lat, lon: producer.lon }, { id: row.preorder_id, label: buyer, lat: row.buyer_lat as number, lon: row.buyer_lon as number })}>
                      <Navigation size={14} aria-hidden="true" />{t('farmMap.market.directions')}
                    </AqButton> : null}
                    <AqButton disabled={busy === row.id} onClick={() => void book(row)}><Truck size={14} aria-hidden="true" />{t('farmMap.market.pickup')}</AqButton>
                  </div>
                ) : null}
              </div>
            );
          })}</MoreRows>
        </DetailSection>
      ) : null}
    </div>
  );
};
