import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Droplets, FlaskConical, Gauge, Hand, Play, Plus, Repeat, Scale, SprayCan, Sprout, Trash2, Waves } from 'lucide-react';
import { runSeason, type HarvestScore, type SeasonEvent, type SeasonReplay } from '../../lib/api.ts';
import { ApiError, failedText } from '../../lib/apiError.ts';
import type { ContractParcel } from '../../lib/contractFarm.ts';
import { FAO_HINTS, ORYZA_HINTS, defaultDraft, planErrors, replayYears, toPlan, type SeasonDraft } from '../../lib/farmmap/seasonPlan.ts';
import { ENGINE_LABEL, series } from '../../lib/farmmap/seasonPlayback.ts';
import { activeLocale, useT, type Key } from '../../lib/i18n.ts';
import { AqSectionLabel } from '../aq/aqLayout.tsx';
import { AqBadge, AqButton } from '../aq/aqPrimitives.tsx';
import type { Band } from '../../lib/inputs/dialMath.ts';
import { ChoiceTiles } from '../inputs/ChoiceTiles.tsx';
import { RollerPicker, type Limit } from '../inputs/RollerPicker.tsx';
import { SeasonDayPicker } from '../inputs/SeasonDayPicker.tsx';
import { DetailSection, KV, More } from './detailParts.tsx';
import { SeasonChart } from './SeasonChart.tsx';
import type { HarvestPrefill } from './HarvestRecords.tsx';

type Kind = SeasonEvent['kind'];
const KINDS: Kind[] = ['irrigate', 'fertiliser', 'spray', 'weed', 'weed_emergence'];
const t1 = (n: number) => (n / 1000).toLocaleString(activeLocale(), { maximumFractionDigits: 1 });

interface NumberFieldProps {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  hint?: string;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  big?: number;
  band?: Band;
  ceiling?: Limit;
}

const NumberField: React.FC<NumberFieldProps> = ({ label, value, onChange, hint, step = 1, min = 0, max = 1000, unit = '', big, band, ceiling }) => (
  <RollerPicker label={label} unit={unit} value={value} min={min} max={max} step={step} big={big} band={band} ceiling={ceiling} hint={hint} onChange={onChange} onClear={() => onChange(null)} />
);

const EVENT_RANGE: Record<string, { max: number; step: number; unit: string }> = {
  mm: { max: 300, step: 5, unit: 'mm' },
  rate_kg_ha: { max: 600, step: 5, unit: 'kg/ha' },
  n_pct: { max: 100, step: 1, unit: '%' },
  rate_g_ai_ha: { max: 5000, step: 25, unit: 'g a.i./ha' },
  dt50_days: { max: 200, step: 1, unit: 'd' },
  phi_days: { max: 120, step: 1, unit: 'd' },
  removed_pct: { max: 100, step: 5, unit: '%' },
  density_m2: { max: 2000, step: 10, unit: '/m²' },
  cousens_i: { max: 100, step: 0.5, unit: '%' },
  cousens_a: { max: 100, step: 0.5, unit: '%' },
};

const KIND_ICON: Record<SeasonEvent['kind'], React.ReactNode> = {
  irrigate: <Droplets size={15} />,
  fertiliser: <FlaskConical size={15} />,
  spray: <SprayCan size={15} />,
  weed: <Hand size={15} />,
  weed_emergence: <Sprout size={15} />,
};

const REGIME_ICON: Record<SeasonDraft['regime'], React.ReactNode> = {
  continuous: <Waves size={15} />,
  awd: <Repeat size={15} />,
  pid: <Gauge size={15} />,
};

function blankEvent(kind: Kind, date: string): SeasonEvent {
  switch (kind) {
    case 'irrigate':
      return { kind, date, mm: 50 };
    case 'fertiliser':
      return { kind, date, product: '', rate_kg_ha: 0, n_pct: 0 };
    case 'spray':
      return { kind, date, product: '', rate_g_ai_ha: 0, dt50_days: 0, phi_days: null, fish_toxic: false };
    case 'weed':
      return { kind, date, method: 'hand', removed_pct: 0 };
    case 'weed_emergence':
      return { kind, date, density_m2: 0, cousens_i: null, cousens_a: null };
  }
}

const EventFields: React.FC<{ event: SeasonEvent; onChange: (e: SeasonEvent) => void }> = ({ event, onChange }) => {
  const t = useT();
  const set = (patch: Record<string, unknown>) => onChange({ ...event, ...patch } as SeasonEvent);
  const text = (key: Key, field: string, value: string) => (
    <label className="aq-fm-trace-field">
      <span className="aq-fm-kv-key">{t(key)}</span>
      <span className="aq-input-wrap"><input className="aq-input" value={value} onChange={(e) => set({ [field]: e.target.value })} /></span>
    </label>
  );
  const num = (key: Key, field: string, value: number | null) => {
    const r = EVENT_RANGE[field] ?? { max: 1000, step: 1, unit: '' };
    return <NumberField label={t(key)} value={value} onChange={(v) => set({ [field]: v })} step={r.step} max={r.max} unit={r.unit} />;
  };
  switch (event.kind) {
    case 'irrigate':
      return num('farmMap.sim.mm', 'mm', event.mm);
    case 'fertiliser':
      return <>{text('farmMap.sim.product', 'product', event.product)}{num('farmMap.sim.rate', 'rate_kg_ha', event.rate_kg_ha)}{num('farmMap.sim.nPct', 'n_pct', event.n_pct)}</>;
    case 'spray':
      return (
        <>
          {text('farmMap.sim.product', 'product', event.product)}
          {num('farmMap.sim.gai', 'rate_g_ai_ha', event.rate_g_ai_ha)}
          {num('farmMap.sim.dt50', 'dt50_days', event.dt50_days)}
          {num('farmMap.sim.phi', 'phi_days', event.phi_days)}
          <label className="aq-fm-check-row">
            <input type="checkbox" checked={event.fish_toxic} onChange={(e) => set({ fish_toxic: e.target.checked })} /> {t('farmMap.sim.fishToxic')}
          </label>
        </>
      );
    case 'weed':
      return num('farmMap.sim.removed', 'removed_pct', event.removed_pct);
    case 'weed_emergence':
      return <>{num('farmMap.sim.density', 'density_m2', event.density_m2)}{num('farmMap.sim.cousensI', 'cousens_i', event.cousens_i)}{num('farmMap.sim.cousensA', 'cousens_a', event.cousens_a)}<p className="aq-fm-note">{t('farmMap.sim.cousensHint')}</p></>;
  }
};

interface SeasonSectionProps {
  farmId: string;
  parcels: ContractParcel[];
  onPlay: (run: SeasonReplay, parcelId: string, replica?: boolean) => void;
  score?: HarvestScore | null;
  onRecordHarvest?: (prefill: HarvestPrefill) => void;
}

export const SeasonSection: React.FC<SeasonSectionProps> = ({ farmId, parcels, onPlay, score, onRecordHarvest }) => {
  const t = useT();
  const today = useMemo(() => new Date(), []);
  const [parcelId, setParcelId] = useState(parcels[0]?.id ?? '');
  const parcel = parcels.find((p) => p.id === parcelId) ?? parcels[0];
  const [draft, setDraft] = useState<SeasonDraft>(() => defaultDraft(parcel ?? { id: '', area_ha: null }, today));
  const [newKind, setNewKind] = useState<Kind>('fertiliser');
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<SeasonReplay | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const generation=useRef(0);
  useEffect(()=>()=>{generation.current++;},[]);
  if (!parcel) return null;
  const invalidate=()=>{
    generation.current++;
    setBusy(false);
    setRun(null);
    setFailed(null);
  };
  const set = (patch: Partial<SeasonDraft>) => {
    invalidate();
    setDraft((d) => ({ ...d, ...patch }));
  };
  const errors = planErrors(draft, today);
  const years = draft.transplant_date && draft.duration_days ? replayYears(today, draft.transplant_date, draft.duration_days) : [];

  const submit = async (): Promise<SeasonReplay | null> => {
    const token=++generation.current;
    setBusy(true);
    setFailed(null);
    try {
      const result = await runSeason(farmId, parcel.id, toPlan(draft));
      if (token!==generation.current) return null;
      setRun(result);
      return result;
    } catch (err) {
      if (token!==generation.current) return null;
      setFailed(`${failedText(err, t('farmMap.sim.failed'))}${err instanceof ApiError && err.requestId ? ` · ${t('farmMap.rec.request', { id: err.requestId })}` : ''}`);
      return null;
    } finally {
      if (token===generation.current) setBusy(false);
    }
  };

  const openField = async () => {
    if (errors.length > 0) {
      setPlanOpen(true);
      return;
    }
    const ready = run ?? (await submit());
    if (ready) onPlay(ready, parcel.id, true);
  };

  const first = run?.years[0];
  const yields = first?.compare.summary.yield_kg_ha;
  const ownWindows = first && 'windows' in (first.engines.own ?? {}) ? (first.engines.own as { windows: { kind: string; start: string | null; detail: string }[] }).windows : [];
  const alert = ownWindows.find((w) => w.kind !== 'harvest');

  return (
    <DetailSection>
      <AqSectionLabel aside={t('farmMap.sim.aside')}>{t('farmMap.sim.title')}</AqSectionLabel>
      <AqButton variant="primary" disabled={busy} onClick={() => void openField()}><Box size={14} aria-hidden="true" />{busy ? t('farmMap.sim.running') : t('farmMap.sim.replica')}</AqButton>
      {planOpen && errors.length > 0 ? <p className="aq-fm-note" role="status">{t('farmMap.sim.open3dNeeds')}</p> : null}
      {run && first && yields ? (
        <>
          <KV
            k={t('farmMap.sim.yieldRange')}
            v={yields.min !== null && yields.max !== null ? `${t1(yields.min)}–${t1(yields.max)} t DM/ha` : '—'}
            sub={t('farmMap.sim.weatherOf', { year: first.year })}
          />
          <div className="aq-fm-badges">
            <AqBadge tone="warning">{t('farmMap.sim.uncalibrated')}</AqBadge>
          </div>
          {alert ? <div className={`aq-alert ${alert.kind === 'phi_block' || alert.kind === 'fish_toxic_spray' ? 'is-error' : 'is-warning'}`} role="status">{t(`farmMap.sim.window.${alert.kind}` as Key)} · {alert.start} · {alert.detail}</div> : null}
          <AqButton variant="primary" onClick={() => onPlay(run, parcel.id)}><Play size={14} aria-hidden="true" />{t('farmMap.sim.play')}</AqButton>
          {onRecordHarvest ? <AqButton onClick={() => onRecordHarvest({ parcel: parcel.id, plan: { ...toPlan(draft), weather_years: [Number(draft.transplant_date.slice(0, 4))] } })}><Scale size={14} aria-hidden="true" />{t('farmMap.harvest.recordSeason')}</AqButton> : null}
          <More label={t('farmMap.sim.byEngine')}>
            {Object.entries(first.engines).map(([name, result]) =>
              'days' in result ? (
                <KV key={name} k={ENGINE_LABEL[name] ?? name} v={typeof result.summary.yield_kg_ha.value === 'number' ? `${t1(result.summary.yield_kg_ha.value)} t DM/ha` : '—'} sub={result.summary.maturity_date ? t('farmMap.sim.matures', { date: result.summary.maturity_date }) : undefined} />
              ) : (
                <KV key={name} k={ENGINE_LABEL[name] ?? name} v="—" sub={t('farmMap.sim.engineFailed', { reason: result.reason })} />
              ),
            )}
            {Object.entries(run.spread).map(([name, s]) => (
              <p key={name} className="aq-fm-note">{t('farmMap.sim.spread', { engine: ENGINE_LABEL[name] ?? name, low: t1(s.yield_kg_ha.min), high: t1(s.yield_kg_ha.max), n: Object.keys(s.yield_kg_ha.years).length })}</p>
            ))}
            <p className="aq-fm-note">{t('farmMap.sim.location', { basis: first.location_basis ?? '—' })}</p>
            {first.soil_note ? <p className="aq-fm-note">{first.soil_note}</p> : null}
            {first.missing.map((m) => <p key={`${m.field}-${m.reason}`} className="aq-fm-note">{m.reason}</p>)}
            {Object.entries(score?.engines ?? {}).filter(([, s]) => s.pairs > 0).map(([name, s]) => (
              <p key={`m-${name}`} className="aq-fm-note">{t('farmMap.harvest.season.measured', { engine: ENGINE_LABEL[name] ?? name, abs: s.mean_abs_pct_error ?? '—', n: s.pairs })}</p>
            ))}
            <p className="aq-fm-note">{score && Object.values(score.engines).some((s) => s.pairs > 0) ? t('farmMap.harvest.season.scored') : t('farmMap.sim.comparison')}</p>
          </More>
          <More label={t('farmMap.sim.charts')}>
            <SeasonChart
              unit="mm"
              cursor={0}
              summary={t('farmMap.sim.chart.water')}
              refValue={first.plan.bund_height_cm * 10}
              refLabel={t('farmMap.sim.bundLine')}
              series={[{ key: 'own', label: ENGINE_LABEL.own, values: series(run, 0, 'own', 'ponded_mm'), tone: 'a' }, { key: 'aquacrop', label: ENGINE_LABEL.aquacrop, values: series(run, 0, 'aquacrop', 'ponded_mm'), tone: 'b' }]}
            />
            <SeasonChart
              unit="kg N/ha"
              cursor={0}
              summary={t('farmMap.sim.chart.n')}
              series={[{ key: 'pool', label: t('farmMap.sim.soilN'), values: series(run, 0, 'own', 'soil_n_kg_ha'), tone: 'a' }, { key: 'up', label: t('farmMap.sim.uptake'), values: series(run, 0, 'own', 'n_uptake_kg_ha'), tone: 'b' }, { key: 'dem', label: t('farmMap.sim.demand'), values: series(run, 0, 'own', 'n_demand_kg_ha'), tone: 'c' }]}
            />
            <SeasonChart
              unit="kg DM/ha"
              cursor={0}
              summary={t('farmMap.sim.chart.biomass')}
              series={Object.keys(first.engines).map((name, i) => ({ key: name, label: ENGINE_LABEL[name] ?? name, values: series(run, 0, name, 'biomass_kg_ha'), tone: (['a', 'b', 'c', 'd'] as const)[i % 4] }))}
            />
            <SeasonChart unit="%" cursor={0} summary={t('farmMap.sim.chart.weeds')} series={[{ key: 'w', label: t('farmMap.sim.tint.weed_loss_pct'), values: series(run, 0, 'own', 'weed_loss_pct'), tone: 'd' }]} />
            <SeasonChart unit="g a.i./ha" cursor={0} summary={t('farmMap.sim.chart.residue')} series={[{ key: 'r', label: t('farmMap.sim.tint.residue'), values: series(run, 0, 'own', 'residue'), tone: 'd' }]} />
          </More>
        </>
      ) : (
        <p className="aq-fm-note">{t('farmMap.sim.intro')}</p>
      )}
      {failed ? <div className="aq-alert is-error" role="alert">{failed}</div> : null}
      <More key={String(planOpen)} label={t('farmMap.sim.plan')} defaultOpen={planOpen}>
        {parcels.length > 1 ? (
          <div className="aq-fm-trace-field">
            <span className="aq-fm-kv-key">{t('farmMap.sim.parcel')}</span>
            <ChoiceTiles label={t('farmMap.sim.parcel')} value={parcel.id} options={parcels.map((p) => ({ value: p.id, label: p.id }))} onChange={id=>{
              const next=parcels.find(p=>p.id===id);
              if (!next) return;
              invalidate();
              setParcelId(id);
              setDraft(defaultDraft(next,today));
            }} />
          </div>
        ) : null}
        <p className="aq-fm-note">{t('farmMap.input.howTo')}</p>
        <SeasonDayPicker label={t('farmMap.sim.transplant')} value={draft.transplant_date} onChange={(date) => set({ transplant_date: date })} spanDays={draft.duration_days} />
        <NumberField label={t('farmMap.sim.duration')} value={draft.duration_days} onChange={(v) => set({ duration_days: v })} min={60} max={200} unit="d" big={10} />
        <NumberField label={t('farmMap.sim.nursery')} value={draft.seedbed_days} onChange={(v) => set({ seedbed_days: v })} max={60} unit="d" />
        <NumberField label={t('farmMap.sim.hills')} value={draft.hills_per_m2} onChange={(v) => set({ hills_per_m2: v })} max={100} unit="/m²" />
        <NumberField label={t('farmMap.sim.plants')} value={draft.plants_per_hill} onChange={(v) => set({ plants_per_hill: v })} max={20} unit="/hill" hint={t('farmMap.sim.spacingHint', { hills: ORYZA_HINTS.hillsPerM2, plants: ORYZA_HINTS.plantsPerHill, days: ORYZA_HINTS.seedbedDays })} />
        <div className="aq-fm-trace-field">
          <span className="aq-fm-kv-key">{t('farmMap.sim.regime')}</span>
          <ChoiceTiles
            label={t('farmMap.sim.regime')}
            value={draft.regime}
            options={(['continuous', 'awd', 'pid'] as const).map((r) => ({ value: r, label: t(`farmMap.sim.${r}` as Key), icon: REGIME_ICON[r] }))}
            onChange={(regime) => set({ regime })}
          />
        </div>
        {draft.regime === 'pid' ? (
          <>
            <NumberField label={t('farmMap.sim.pidSetpoint')} value={draft.pid_setpoint_cm} onChange={(v) => set({ pid_setpoint_cm: v })} min={1} max={30} unit="cm" ceiling={draft.bund_height_cm === null ? undefined : { at: draft.bund_height_cm - 0.01, span: 10 }} />
            <NumberField label={t('farmMap.sim.pidMax')} value={draft.pid_max_mm_day} onChange={(v) => set({ pid_max_mm_day: v })} min={1} max={300} step={5} unit="mm/d" />
            <More label={t('farmMap.sim.pidGains')}>
              <NumberField label="Kp" value={draft.pid_kp} onChange={(v) => set({ pid_kp: v ?? 0 })} step={0.05} max={5} />
              <NumberField label="Ki" value={draft.pid_ki} onChange={(v) => set({ pid_ki: v ?? 0 })} step={0.01} max={2} />
              <NumberField label="Kd" value={draft.pid_kd} onChange={(v) => set({ pid_kd: v ?? 0 })} step={0.05} max={5} />
              <p className="aq-fm-note">{t('farmMap.sim.pidHint')}</p>
            </More>
          </>
        ) : null}
        {draft.regime === 'awd' ? <NumberField label={t('farmMap.sim.awdThreshold')} value={draft.awd_threshold_cm} onChange={(v) => set({ awd_threshold_cm: v })} min={-40} max={0} unit="cm" /> : null}
        <NumberField label={t('farmMap.sim.reflood')} value={draft.reflood_cm} onChange={(v) => set({ reflood_cm: v })} max={50} unit="cm" ceiling={draft.bund_height_cm === null ? undefined : { at: draft.bund_height_cm - 0.01, span: 10 }} />
        <NumberField label={t('farmMap.sim.bund')} value={draft.bund_height_cm} onChange={(v) => set({ bund_height_cm: v })} min={5} max={150} unit="cm" big={10} band={{ min: FAO_HINTS.bundMinCm }} hint={t('farmMap.sim.bundHint', { min: FAO_HINTS.bundMinCm, rec: FAO_HINTS.bundRecommendedCm })} />
        <label className="aq-fm-check-row">
          <input type="checkbox" checked={draft.fish} onChange={(e) => set({ fish: e.target.checked, trench: e.target.checked ? draft.trench ?? { depth_cm: 0, width_cm: 0, share_pct: 0 } : null })} /> {t('farmMap.sim.fish')}
        </label>
        {draft.fish && draft.trench ? (
          <>
            <NumberField label={t('farmMap.sim.trenchDepth')} value={draft.trench.depth_cm} onChange={(v) => set({ trench: { ...draft.trench!, depth_cm: v ?? 0 } })} max={200} step={5} unit="cm" band={{ min: FAO_HINTS.trenchDepthCm[0], max: FAO_HINTS.trenchDepthCm[1] }} />
            <NumberField label={t('farmMap.sim.trenchWidth')} value={draft.trench.width_cm} onChange={(v) => set({ trench: { ...draft.trench!, width_cm: v ?? 0 } })} max={400} step={10} unit="cm" band={{ min: FAO_HINTS.trenchWidthCm[0], max: FAO_HINTS.trenchWidthCm[1] }} />
            <NumberField label={t('farmMap.sim.trenchShare')} value={draft.trench.share_pct} onChange={(v) => set({ trench: { ...draft.trench!, share_pct: v ?? 0 } })} max={50} step={0.5} unit="%" band={{ min: FAO_HINTS.refugeSharePct[0], max: FAO_HINTS.refugeSharePct[1] }} hint={t('farmMap.sim.trenchHint', { w1: FAO_HINTS.trenchWidthCm[0], w2: FAO_HINTS.trenchWidthCm[1], d1: FAO_HINTS.trenchDepthCm[0], d2: FAO_HINTS.trenchDepthCm[1], s1: FAO_HINTS.refugeSharePct[0], s2: FAO_HINTS.refugeSharePct[1] })} />
          </>
        ) : null}
        <p className="aq-fm-note"><a href={FAO_HINTS.source} target="_blank" rel="noreferrer">{t('farmMap.sim.faoSource')}</a></p>
        <NumberField label={t('farmMap.sim.percolation')} value={draft.percolation_mm_day} onChange={(v) => set({ percolation_mm_day: v })} max={100} step={0.5} unit="mm/d" />
        <NumberField label={t('farmMap.sim.soilNStart')} value={draft.soil_n_kg_ha} onChange={(v) => set({ soil_n_kg_ha: v })} max={1000} step={5} unit="kg/ha" />
        <fieldset className="aq-fm-years">
          <legend className="aq-fm-kv-key">{t('farmMap.sim.years')}</legend>
          {years.map((y) => (
            <label key={y} className="aq-fm-check-row">
              <input type="checkbox" checked={draft.weather_years.includes(y)} onChange={(e) => set({ weather_years: e.target.checked ? [...draft.weather_years, y].sort().reverse() : draft.weather_years.filter((x) => x !== y) })} /> {y}
            </label>
          ))}
        </fieldset>
        <AqSectionLabel>{t('farmMap.sim.events')}</AqSectionLabel>
        {draft.events.map((event, i) => (
          <div key={`${event.kind}-${i}`} className="aq-fm-event">
            <div className="aq-fm-event-head">
              <b>{t(`farmMap.sim.kind.${event.kind}` as Key)}</b>
              <button type="button" className="aq-icon-btn" aria-label={t('farmMap.sim.remove')} onClick={() => set({ events: draft.events.filter((_, j) => j !== i) })}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
            <SeasonDayPicker label={t('farmMap.sim.date')} value={event.date} onChange={(date) => set({ events: draft.events.map((x, j) => (j === i ? { ...x, date } : x)) })} />
            <EventFields event={event} onChange={(next) => set({ events: draft.events.map((x, j) => (j === i ? next : x)) })} />
          </div>
        ))}
        <div className="aq-fm-event-add">
          <ChoiceTiles label={t('farmMap.sim.kindLabel')} value={newKind} options={KINDS.map((k) => ({ value: k, label: t(`farmMap.sim.kind.${k}` as Key), icon: KIND_ICON[k] }))} onChange={setNewKind} />
          <AqButton onClick={() => set({ events: [...draft.events, blankEvent(newKind, draft.transplant_date)] })}><Plus size={14} aria-hidden="true" />{t('farmMap.sim.addEvent')}</AqButton>
        </div>
        {errors.map((e) => <p key={e} className="aq-fm-note is-error">{t(e)}</p>)}
        <AqButton variant="primary" disabled={busy || errors.length > 0} onClick={() => void submit()}>{busy ? t('farmMap.sim.running') : t('farmMap.sim.run')}</AqButton>
      </More>
    </DetailSection>
  );
};
