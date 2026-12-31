import { AssumptionList, type Assumption } from './AssumptionList';
import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { request } from '../lib/api';
import { ApiError } from '../lib/apiError';
import { draftOffer, draftStorage, removeDraft, saveDraft, type ComparisonDraft, type DraftOffer } from '../lib/comparisonDraft';
import { activeSession } from '../lib/session';
import { useLang } from '../lib/i18n';
import type { ScenarioContext } from '../lib/scenario';
import type { Benchmark } from './RegionalRecords';
import './Hybrid.css';

type Props = { context: ScenarioContext; benchmark: Benchmark | null; onBrowse: () => void };
type Option = {
  paddy_tonnes: number;
  quantity: number;
  unit: string;
  total_mmk: number | null;
  sales_mmk: number | null;
  margin_mmk: number | null;
  missing: string[];
  break_even_mmk: number | null;
  covered: boolean;
  sensitivity_per_mmk: number;
};
type YieldSource = 'entered' | 'regional_record' | 'edited_regional_record';
type Result = {
  simulated: boolean;
  yield_basis: { value: number; unit: string; source: YieldSource; period: string | null };
  inputs: { context: ScenarioContext };
  assumptions: Assumption[];
  rice: Option;
  mixed: Option;
  difference_mmk: number | null;
  revision: number;
  calculation_version: string;
};
const costs = {
  seed: ['Seed', 'မျိုးစေ့'],
  field_inputs: ['Field inputs', 'သွင်းအားစု'],
  labor: ['Labor', 'လုပ်အားခ'],
  water: ['Water', 'ရေ'],
  energy: ['Energy', 'စွမ်းအင်'],
  transport: ['Transport', 'သယ်ယူခ'],
  shared: ['Other shared costs', 'အခြားပူးတွဲစရိတ်'],
};
const format = (n: number | null) =>
  n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 3 });
const numeric = (s: string | undefined) => (s ? Number(s) : null);
type Draft = Record<string, string>;

export function Hybrid({ context, benchmark, onBrowse }: Props) {
  const my = useLang() === 'my';
  const t = (en: string, mm: string) => (my ? mm : en);
  const [common, setCommon] = useState<Draft>({ rice_cycles: '1' });
  const [animals, setAnimals] = useState<Record<string, Draft>>({});
  const [kind, setKind] = useState('fish');
  const [applied, setApplied] = useState<Benchmark | null>(null);
  const [manual, setManual] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const account = activeSession()?.account;
  const [offer, setOffer] = useState<DraftOffer | null>(() => draftOffer(draftStorage(), account, context));
  const [undo, setUndo] = useState<{ values: ComparisonDraft; offer: DraftOffer } | null>(null);
  const [kept, setKept] = useState<'none' | 'saved' | 'failed'>('none');
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current || !account) return;
    const saved = saveDraft(draftStorage(), account, context, { common, animals, kind, applied, manual, revision });
    setKept(saved ? 'saved' : 'failed');
  }, [account, context, common, animals, kind, applied, manual, revision]);
  function fill(values: ComparisonDraft) {
    pending.current?.abort();
    setCommon(values.common);
    setAnimals(values.animals);
    setKind(values.kind);
    setApplied(values.applied);
    setManual(values.manual);
    setRevision(values.revision);
    setResult(null);
    setError('');
    setBusy(false);
  }
  function restore(chosen: DraftOffer) {
    setUndo({ values: { common, animals, kind, applied, manual, revision }, offer: chosen });
    fill(chosen.entry.draft);
    setOffer(null);
  }
  function discard() {
    touched.current = false;
    removeDraft(draftStorage(), account, context);
    setOffer(null);
    setUndo(null);
    setKept('none');
  }
  useEffect(() => () => pending.current?.abort(), []);
  const poultry = kind === 'poultry';
  const animal = animals[kind] ?? { cycles: '1' };
  const unit = poultry ? t('bird', 'ကောင်') : 'kg';
  const yieldValue = applied ? (manual ?? String(applied.yield_tonnes_per_ha)) : common.yield;
  const eligible =
    benchmark &&
    benchmark.region_id === context.region_id &&
    context.crop_id === 'paddy' &&
    benchmark.crop_id === 'paddy' &&
    benchmark.season === 'unspecified' &&
    benchmark.yield_tonnes_per_ha != null &&
    benchmark.available_on &&
    benchmark.available_on <= common.start &&
    benchmark.available_on <= new Date().toISOString().slice(0, 10);
  function edit() {
    touched.current = true;
    setUndo(null);
    pending.current?.abort();
    setRevision((v) => v + 1);
    setResult(null);
    setError('');
    setBusy(false);
  }
  function input(
    key: string,
    label: string,
    group: 'common' | 'animal' = 'common',
    optional = false,
    type = 'number',
  ) {
    const local = group === 'animal';
    const value = key === 'yield' ? yieldValue : (local ? animal : common)[key];
    return (
      <label key={key}>
        {label}
        <input
          type={type}
          required={!optional}
          min={type === 'number' ? 0 : undefined}
          max={key === 'survival_pct' ? 100 : undefined}
          step={
            ['cycles', 'rice_cycles', 'stocked_per_cycle', 'rice_days', 'cycle_days'].includes(key)
              ? 1
              : 'any'
          }
          value={value ?? ''}
          onChange={(e) => {
            edit();
            const next = e.currentTarget.value;
            if (key === 'start' && applied && next < applied.available_on) {
              setApplied(null);
              setManual(null);
              setError(
                t(
                  'Catalogue entry is later than the start date. Original yield restored.',
                  'ရွေးထားသောရက်ထက် နောက်ကျသော အချက်အလက်ကို ဖယ်ရှားပြီး မူလတန်ဖိုး ပြန်ထားသည်။',
                ),
              );
            }
            if (key === 'yield' && applied) setManual(next);
            else if (local) setAnimals({ ...animals, [kind]: { ...animal, [key]: next } });
            else setCommon({ ...common, [key]: next });
          }}
        />
      </label>
    );
  }
  async function compare(event: React.FormEvent) {
    event.preventDefault();
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    setResult(null);
    const body = {
      context,
      revision,
      independent_yield: Number(common.yield),
      benchmark: applied
        ? {
            benchmark_id: applied.benchmark_id,
            version: applied.version,
            target: 'aggregate_paddy_t_ha',
            override: manual === null ? null : Number(manual),
          }
        : null,
      worksheet: {
        start: common.start,
        end: common.end,
        area_source: 'simulated',
        usable_ha: Number(common.usable_ha),
        rice_days: Number(common.rice_days),
        rice_cycles: Number(common.rice_cycles),
        paddy_price_mmk_kg: numeric(common.paddy_price),
        costs_mmk: Object.fromEntries(Object.keys(costs).map((k) => [k, numeric(common[k])])),
        enterprise: {
          kind,
          species: animal.species,
          ...Object.fromEntries(
            Object.entries(animal)
              .filter(([k]) => k !== 'species')
              .map(([k, v]) => [k, numeric(v)]),
          ),
        },
      },
    };
    try {
      const data = await request<Result>('/api/v1/agriquill/simulations/compare', {
        method: 'POST',
        body: JSON.stringify(body),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      });
      if (
        data.revision !== revision ||
        data.simulated !== true ||
        data.inputs.context.scenario_id !== context.scenario_id ||
        data.inputs.context.parcel_id !== context.parcel_id
      )
        throw Error('Comparison scope changed');
      if (!controller.signal.aborted) setResult(data);
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && e.status === 409)
        setError(
          t(
            'Selection changed. Review the field and benchmark again.',
            'ရွေးချယ်မှု ပြောင်းလဲပါသည်။ ထပ်မံစစ်ဆေးပါ။',
          ),
        );
      else if (e instanceof ApiError && e.status === 422) {
        let detail = e.message;
        try {
          const first = JSON.parse(detail)[0];
          detail = first.loc.slice(2).join(' · ') + ' ' + first.msg;
        } catch {}
        setError(t('Check dates, area and inputs. ', 'ရက်စွဲနှင့် ဧရိယာ ပြန်စစ်ပါ။ ') + detail);
      } else
        setError(
          t('Comparison unavailable. Check access and retry.', 'နှိုင်းယှဉ်၍မရပါ။ ထပ်ကြိုးစားပါ။'),
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const missingLabels: Record<string, string> = {
    ...Object.fromEntries(Object.entries(costs).map(([key, label]) => [key, label[my ? 1 : 0]])),
    stock: t('Stock', 'မျိုးကောင်'),
    feed: t('Feed', 'အစာ'),
    extra: t('Other extra costs', 'အပိုစရိတ်'),
    paddy_price: t('Paddy price', 'စပါးဈေး'),
    enterprise_price: t('Sale price', 'ရောင်းဈေး'),
    break_even_out_of_range: t(
      'Break-even outside range',
      'အရှုံးအမြတ်မျှဈေး သတ်မှတ်ဘောင်ကျော်နေသည်',
    ),
  };
  const yieldSources: Record<YieldSource, string> = {
    entered: t('entered by you, not measured', 'သင်ထည့်ထားသည်၊ တိုင်းတာထားခြင်း မဟုတ်ပါ'),
    regional_record: t('regional record, not this field', 'ဒေသမှတ်တမ်း၊ ဤလယ်ကွင်း၏ တန်ဖိုး မဟုတ်ပါ'),
    edited_regional_record: t('regional record, edited by you', 'ဒေသမှတ်တမ်းကို သင်ပြင်ဆင်ထားသည်'),
  };
  const kinds = {
    fish: t('Rice + fish', 'စပါးနှင့်ငါး'),
    shrimp: t('Rice + shrimp', 'စပါးနှင့်ပုစွန်'),
    poultry: t('Rice + poultry', 'စပါးနှင့်ကြက်'),
  };
  if (context.crop_id !== 'paddy')
    return (
      <p>
        {t(
          'Select a paddy field to compare rice systems.',
          'စပါးစိုက်စနစ် နှိုင်းယှဉ်ရန် စပါးခင်း ရွေးပါ။',
        )}
      </p>
    );
  if (offer) {
    const { draft, savedAt, scope } = offer.entry;
    const review = offer.status === 'review';
    const saved = draft.animals[draft.kind] ?? {};
    const rows = [
      [t('Aggregate paddy', 'စုစုပေါင်းစပါး') + ' (t/ha)', draft.manual ?? (draft.applied ? String(draft.applied.yield_tonnes_per_ha) : draft.common.yield)],
      [t('Usable after exclusions', 'အသုံးပြုနိုင်သော မြေ') + ' (ha)', draft.common.usable_ha],
      [t('Start', 'စတင်ရက်'), draft.common.start],
      [t('End', 'ပြီးဆုံးရက်'), draft.common.end],
      [kinds[draft.kind as keyof typeof kinds], saved.species],
    ];
    return (
      <div className="aq-hybrid" data-draft-status={offer.status}>
        <section>
          <strong>
            {t('Unfinished comparison', 'မပြီးသေးသော နှိုင်းယှဉ်မှု')} · {context.farm_id} / {context.parcel_id}
          </strong>
          <p>
            {t('Saved on this device', 'ဤဖုန်းတွင် သိမ်းထားသည်')} · {new Date(savedAt).toLocaleString(my ? 'my-MM' : 'en-GB')}
          </p>
          {review && (
            <p role="alert">
              {t(
                'The farm contract changed after you saved this. Check each value before using it.',
                'သင်သိမ်းပြီးနောက် စာချုပ် ပြောင်းလဲသွားသည်။ မသုံးမီ တန်ဖိုးတိုင်းကို စစ်ဆေးပါ။',
              )}{' '}
              {scope.contract_hash?.slice(0, 12) ?? '—'} → {context.contract_hash?.slice(0, 12) ?? '—'}
            </p>
          )}
          <dl>
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value || '—'}</dd>
              </div>
            ))}
          </dl>
          <div>
            <button type="button" className="wb-button" onClick={() => restore(offer)}>
              {review ? t('Use these values as a new draft', 'မူကြမ်းအသစ်အဖြစ် သုံးရန်') : t('Restore draft', 'မူကြမ်း ပြန်ဖွင့်ရန်')}
            </button>
            <button type="button" className="wb-button" onClick={discard}>
              {t('Discard draft', 'မူကြမ်း ဖျက်ရန်')}
            </button>
          </div>
        </section>
      </div>
    );
  }
  return (
    <form className="aq-hybrid" onSubmit={compare}>
      <strong>
        {t('Paddy comparison · simulation', 'စပါး နှိုင်းယှဉ်မှု · သရုပ်ပြ')} · {context.parcel_id}{' '}
        · r{revision}
      </strong>
      {undo && (
        <p aria-live="polite">
          {t('Draft restored. Nothing has been sent.', 'မူကြမ်း ပြန်ဖွင့်ပြီးပါပြီ။ မည်သည့်အရာမျှ မပို့ရသေးပါ။')}{' '}
          <button
            type="button"
            className="wb-button"
            onClick={() => {
              fill(undo.values);
              setOffer(undo.offer);
              setUndo(null);
            }}
          >
            {t('Undo restore', 'ပြန်ဖွင့်ခြင်း ပယ်ဖျက်ရန်')}
          </button>
        </p>
      )}
      {kept === 'saved' && (
        <p aria-live="polite">
          {t('Draft saved on this device only.', 'မူကြမ်းကို ဤဖုန်းတွင်သာ သိမ်းထားသည်။')}{' '}
          <button
            type="button"
            className="wb-button"
            onClick={() => {
              if (!window.confirm(t('Discard this draft and clear the form?', 'မူကြမ်းကို ဖျက်ပြီး ပုံစံကို ရှင်းမလား။'))) return;
              discard();
              fill({ common: { rice_cycles: '1' }, animals: {}, kind: 'fish', applied: null, manual: null, revision: 0 });
            }}
          >
            {t('Discard draft', 'မူကြမ်း ဖျက်ရန်')}
          </button>
        </p>
      )}
      {kept === 'failed' && (
        <p role="alert">
          {t('This draft could not be saved on this device. Finish before leaving.', 'ဤဖုန်းတွင် မူကြမ်း မသိမ်းနိုင်ပါ။ မထွက်မီ ပြီးအောင်လုပ်ပါ။')}
        </p>
      )}
      <p>
        {t(
          'Use hypothetical inputs for both options. One interval, concurrent enterprises. No annualization.',
          'တူညီသောကာလတစ်ခုအတွက် ခန့်မှန်းတန်ဖိုးများ ထည့်ပါ။',
        )}
      </p>
      <fieldset>
        {input('start', t('Start', 'စတင်ရက်'), 'common', false, 'date')}
        {input('end', t('End', 'ပြီးဆုံးရက်'), 'common', false, 'date')}
        {input('usable_ha', t('Usable after exclusions', 'အသုံးပြုနိုင်သော မြေ') + ' (ha)')}
        {input('rice_days', t('Days per rice cycle', 'စပါးတစ်ကြိမ် ကြာရက်'))}
        {input('rice_cycles', t('Rice cycles', 'စပါးစိုက်ကြိမ်'))}
        {input('yield', t('Aggregate paddy', 'စုစုပေါင်းစပါး') + ' (t/ha)')}
      </fieldset>
      <button type="button" className="wb-button" onClick={onBrowse}>
        {t('Browse regional yields', 'ဒေသထွက်နှုန်းများ')}
      </button>
      {benchmark && (manual !== null || benchmark.benchmark_id !== applied?.benchmark_id) && (
        <section>
          <strong>
            {t('Preview assumption', 'ယူဆချက် အကြိုကြည့်')} · {benchmark.region_id} ·{' '}
            {benchmark.reporting_period} · {benchmark.crop_id}
          </strong>
          <p>
            {common.yield || '—'} → {format(benchmark.yield_tonnes_per_ha)} t/ha ·{' '}
            {benchmark.source_id} · {benchmark.source_table} · PDF {benchmark.source_page} ·{' '}
            {benchmark.available_on}
          </p>
          {eligible && common.yield ? (
            <button
              type="button"
              className="wb-button"
              onClick={() => {
                edit();
                setApplied(benchmark);
                setManual(null);
              }}
            >
              {t('Apply to both options', 'နှစ်မျိုးလုံးသို့ အသုံးပြု')}
            </button>
          ) : (
            <p>
              {t(
                'Requires original yield, matching paddy region and start on or after catalogue date.',
                'မူလထွက်နှုန်း၊ တူညီသောဒေသနှင့် စာရင်းသွင်းပြီးနောက်ရက် လိုအပ်သည်။',
              )}
            </p>
          )}
        </section>
      )}
      {applied && (
        <section>
          <strong>{t('Applied benchmark', 'အသုံးပြုထားသည့် စံနှုန်း')} · {applied.region_name}</strong>
          {applied.source_id} · {applied.reporting_period} · {applied.source_table} · PDF{' '}
          {applied.source_page} · {format(applied.yield_tonnes_per_ha)} t/ha{' '}
          {manual !== null && t(' · edited', ' · ပြင်ဆင်ပြီး')}
          <button
            type="button"
            className="wb-button"
            onClick={() => {
              edit();
              setApplied(null);
              setManual(null);
            }}
          >
            {t('Undo to', 'မူလသို့')} {common.yield} t/ha
          </button>
        </section>
      )}
      <h3>{t('Additional enterprise', 'တွဲဖက်လုပ်ငန်း')}</h3>
      <div>
        {Object.entries(kinds).map(([k, v]) => (
          <button
            type="button"
            key={k}
            className="wb-button"
            aria-pressed={kind === k}
            onClick={() => {
              edit();
              setKind(k);
            }}
          >
            {kind === k && <Check size={15} aria-hidden />}
            {v}
          </button>
        ))}
      </div>
      <p>
        {t(
          'TO VERIFY with local extension • Species, water suitability and cycle. Subtract only dedicated land. Shared water stays in rice.',
          'မျိုးစိတ်၊ ရေနှင့် စိုက်ပျိုးကာလ စစ်ဆေးရန်။ သီးသန့်မြေကိုသာ နုတ်ပါ။',
        )}
      </p>
      <fieldset>
        {input('species', t('Species', 'မျိုးစိတ်'), 'animal', false, 'text')}
        {input('exclusive_ha', t('Dedicated land', 'သီးသန့်မြေ') + ' (ha)', 'animal')}
        {input('cycle_days', t('Days per cycle', 'တစ်ကြိမ် ကြာရက်'), 'animal')}
        {input('cycles', t('Cycles', 'အကြိမ်ရေ'), 'animal')}
        {input('stocked_per_cycle', t('Count per cycle', 'တစ်ကြိမ် အကောင်ရေ'), 'animal')}
        {input('survival_pct', t('Survival', 'ရှင်သန်နှုန်း') + ' (%)', 'animal')}
        {!poultry &&
          input('harvest_kg', t('Weight each', 'တစ်ကောင် အလေးချိန်') + ' (kg)', 'animal')}
        {!poultry &&
          input('salinity_ppt', t('Salinity', 'ဆားငန်နှုန်း') + ' (ppt)', 'animal', true)}
      </fieldset>
      <h3>{t('Prices and costs · MMK', 'ဈေးနှုန်းနှင့် ကုန်ကျစရိတ် · ကျပ်')}</h3>
      <p>
        {t(
          'Whole interval partial budget. Blank means unknown. Enter 0 only if free. Same rice budget in both options. Excludes amortized capital, pond/dyke earthworks, depreciation, and unpaid family labor unless entered below.',
          'ကာလတစ်ခုလုံး တစ်စိတ်တစ်ပိုင်း ဘတ်ဂျက်။ မသိပါက ကွက်လပ်ထားပါ။ စပါးစရိတ်တူသည်။ မြေတူး/ကန်သင်းဖို့စရိတ်၊ အရင်းအနှီးနှင့် အိမ်သားလုပ်အားခ မပါ။',
        )}
      </p>
      <fieldset>
        {input('paddy_price', t('Paddy', 'စပါး') + ' (MMK/kg)', 'common', true)}
        {Object.entries(costs).map(([key, label]) => input(key, label[my ? 1 : 0], 'common', true))}
      </fieldset>
      <h4>{kinds[kind as keyof typeof kinds]}</h4>
      <fieldset>
        {input(
          'price_mmk_per_unit',
          t('Sale price', 'ရောင်းဈေး') + ' (MMK/' + unit + ')',
          'animal',
          true,
        )}
        {input('stock_mmk', t('Stock', 'မျိုးကောင်'), 'animal', true)}
        {input('feed_mmk', t('Feed', 'အစာ'), 'animal', true)}
        {input('extra_mmk', t('Other extra costs', 'အပိုစရိတ်'), 'animal', true)}
      </fieldset>
      <button type="submit" className="wb-button" disabled={busy}>
        {busy ? '…' : t('Compare scenarios', 'နှိုင်းယှဉ်ရန်')}
      </button>
      {error && <p role="alert">{error}</p>}
      {result && (
        <section role="status" className="tabular-nums">
          <strong>
            {t('Margin change', 'အမြတ်ပြောင်းလဲမှု')} · {format(result.difference_mmk)} MMK
          </strong>
          <p data-yield-source={result.yield_basis.source}>
            {t('Estimated yield used', 'အသုံးပြုထားသော ခန့်မှန်းအထွက်')} · {format(result.yield_basis.value)}{' '}
            {result.yield_basis.unit} · {yieldSources[result.yield_basis.source]}
            {result.yield_basis.period && ' · ' + result.yield_basis.period}
          </p>
          <AssumptionList assumptions={result.assumptions} />
          {[result.rice, result.mixed].map((o, i) => (
            <div key={i}>
              <h4>
                {i ? kinds[kind as keyof typeof kinds] : t('Paddy', 'စပါး')} ·{' '}
                {format(o.paddy_tonnes)} t {i ? ' + ' + format(o.quantity) + ' ' + unit : ''}
              </h4>
              {t('Sales − costs = margin', 'ရောင်းရငွေ − စရိတ် = အမြတ်')} · {format(o.sales_mmk)} −{' '}
              {format(o.total_mmk)} = {format(o.margin_mmk)} MMK
              <p>
                {t(
                  'Sales change per 1 MMK/unit price increase',
                  'တစ်ယူနစ် ၁ ကျပ် တိုးပါက ရောင်းရငွေ အပြောင်းအလဲ',
                )}{' '}
                · {format(o.sensitivity_per_mmk)} MMK
              </p>
              <p>
                {t('Break-even', 'အရှုံးအမြတ်မျှဈေး')} · {format(o.break_even_mmk)} MMK/
                {i ? unit : 'kg'} {o.covered && t('Paddy covers costs', 'စပါးဖြင့် စရိတ်ကျေ')}{' '}
                {!o.quantity && t('No saleable output', 'ရောင်းစရာမရှိ')}
              </p>
              {!!o.missing.length && (
                <p>
                  {t('Missing', 'လိုအပ်သည်')} ·{' '}
                  {o.missing.map((key) => missingLabels[key] ?? key).join(', ')}
                </p>
              )}
            </div>
          ))}
          <a
            download="simulated-comparison.json"
            href={
              'data:application/json;charset=utf-8,' +
              encodeURIComponent(JSON.stringify(result, null, 2))
            }
          >
            {t('Export simulation', 'သရုပ်ပြမှု သိမ်းရန်')} · {result.calculation_version}
          </a>
        </section>
      )}
    </form>
  );
}
