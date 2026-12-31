import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Briefcase, ClipboardCheck, RefreshCw, Sprout, Wifi, WifiOff } from 'lucide-react';
import type { CrewTask, LivePaddy, LivePlan } from '../../data/ops/types.ts';
import { getSummary, planLive, request, type FarmSummary } from '../../lib/api.ts';
import { blockedLabel, slotLabel, waterStatus, type Tone, type WaterCode } from '../../lib/liveOps.ts';
import { useLang, useT, type Key } from '../../lib/i18n.ts';
import { farmLoadProblem } from '../../lib/contractFarm.ts';
import { HerdPanel } from './HerdPanel.tsx';
import { LanguagePicker } from './LanguagePicker.tsx';
import { SignOutButton } from '../SignOutButton.tsx';
import { Skyline } from '../yangon/DeltaScene.tsx';
import { AccessCodeField } from './AccessCodeField.tsx';
import { DecisionReview, ProposalList } from './ProposalList.tsx';
import { FloodCard, isFloodWarning, useFarmWeather, useFlood } from './FloodCard.tsx';
import { FollowupList, ReportBlocked, RequestNotice } from './Followups.tsx';
import { TubeReadingForm } from './TubeReadingForm.tsx';
import { nextStep, type NextStep } from '../../lib/nextStep.ts';
import { useFarmField, type FarmField } from './useFarmField.ts';
import { activeSession, fieldFarmName, fieldPlots, fieldVerifiedAt, rememberPlot, type CapturePlot } from '../../lib/session.ts';
import { archiveLegacyQueue } from '../../lib/fieldStore.ts';

type Role = 'crew' | 'manager' | 'buyer';

const ROLES: { id: Role; label: Key; icon: typeof Sprout }[] = [
  { id: 'crew', label: 'role.crew', icon: Sprout },
  { id: 'manager', label: 'role.manager', icon: ClipboardCheck },
  { id: 'buyer', label: 'role.buyer', icon: Briefcase },
];

const STATUS_KEY: Record<WaterCode, Key> = {
  unknown: 'status.unknown',
  ripening: 'status.ripening',
  below: 'status.below',
  soon: 'status.soon',
  ok: 'status.ok',
};

const ROLE_KEY = 'agriquill.fieldRole';
const TONE_CHIP: Record<Tone, string> = { ok: 'is-green', watch: 'is-amber', act: 'is-red', unknown: '' };

function initialRole(): Role {
  try {
    const saved = localStorage.getItem(ROLE_KEY);
    return saved === 'manager' || saved === 'buyer' ? saved : 'crew';
  } catch {
    return 'crew';
  }
}

function numberAt(thresholds: Record<string, unknown> | undefined, key: string, fallback: number): number {
  const value = thresholds?.[key];
  return typeof value === 'number' ? value : fallback;
}

function TaskLine({ task, field }: { task: CrewTask; field?: FarmField }) {
  const t = useT();
  const slot = slotLabel(task.schedule?.start, task.schedule?.end);
  const blocked = blockedLabel(task.blocked_reason);
  return (
    <li className="ops-task">
      <h4>{task.title}</h4>
      <p className="mt-1 text-[13px] font-semibold">
        {blocked ? (
          <span className="text-(--ops-red)">{blocked}</span>
        ) : slot ? (
          t('task.when', { slot })
        ) : (
          t('task.info')
        )}
      </p>
      {task.actuation && !blocked && <p className="mt-1 text-[12px] text-(--ops-ink-2)">{t('task.needsApproval')}</p>}
      {field && <ReportBlocked task={task} field={field} />}
    </li>
  );
}

function openPaddy(id: string) {
  const row = document.getElementById(`paddy-${id}`);
  if (row?.getAttribute('aria-expanded') === 'false') row.click();
  requestAnimationFrame(() => row?.parentElement?.querySelector('input')?.focus());
}

function NextStepCard({ step }: { step: NextStep }) {
  const my = useLang() === 'my';
  const slot = step.kind === 'job' || step.kind === 'passed' ? slotLabel(step.task.schedule?.start, step.task.schedule?.end) : null;
  const title =
    step.kind === 'measure'
      ? my
        ? `${step.paddyId} တွင် ရေအနက် တိုင်းပါ`
        : `Measure the water in ${step.paddyId}`
      : step.kind === 'none'
        ? my
          ? 'ယနေ့ လုပ်ရန် မကျန်ပါ'
          : 'Nothing left to do today'
        : step.task.title;
  const why =
    step.kind === 'measure'
      ? my
        ? 'လက်ရှိ ဖတ်ချက် မရှိသေးပါ။'
        : 'There is no current reading yet.'
      : step.kind === 'job'
        ? step.task.actuation
          ? my
            ? 'တာဝန်ခံ အတည်မပြုမီ စက်မဖွင့်ပါနှင့်။'
            : 'Wait for the manager to approve before any machine runs.'
          : null
        : step.kind === 'blocked'
          ? my
            ? 'ယခု မလုပ်ပါနှင့်။'
            : 'Do not start this now.'
          : step.kind === 'passed'
            ? my
              ? 'သတ်မှတ်ချိန် ကျော်သွားပါပြီ။ ပြီးမပြီး တာဝန်ခံနှင့် စစ်ပါ။'
              : 'The planned time has passed. Check with the manager whether it was done.'
            : my
            ? 'နောက်တစ်ကြိမ် ရေတိုင်းပြီးလျှင် ပြန်ကြည့်ပါ။'
            : 'Check again after the next water reading.';
  return (
    <section className="ops-task field-step mb-4" aria-labelledby="next-step">
      <h2 id="next-step" className="text-[13px] font-semibold text-(--ops-ink-2)">
        {my ? 'နောက်လုပ်ရန်' : 'Next step'}
      </h2>
      <p className="field-step-title wrap-anywhere">{title}</p>
      {slot && <p className="mt-1 text-[13px] tabular-nums">{slot}</p>}
      {step.kind === 'blocked' && (
        <p className="mt-1 text-[13px] text-(--ops-red)">{blockedLabel(step.task.blocked_reason)}</p>
      )}
      {why && <p className="mt-1 text-[13px] text-(--ops-ink-2)">{why}</p>}
      {step.kind === 'measure' && step.more > 0 && (
        <p className="mt-1 text-[13px] text-(--ops-ink-2) tabular-nums">
          {my ? `ဖတ်ချက်လိုသော အခြားကွက် ${step.more}` : `Other fields needing a reading: ${step.more}`}
        </p>
      )}
      {step.kind === 'measure' && (
        <button type="button" className="ops-btn is-primary" onClick={() => openPaddy(step.paddyId)}>
          {my ? 'ရေအနက် မှတ်ရန်' : 'Write the water level'}
        </button>
      )}
    </section>
  );
}

function PaddyCard({
  farmId,
  plot,
  paddy,
  stage,
  floor,
  ahead,
  field,
}: {
  paddy: LivePaddy;
  farmId: string;
  plot?: CapturePlot;
  stage: string;
  floor: number;
  ahead: number[] | undefined;
  field: FarmField;
}) {
  const t = useT();
  const [open, setOpen] = useState(!!plot?.resume);
  const my = useLang() === 'my';
  const toggle = () => {
    if (plot) rememberPlot(farmId, plot, !open);
    setOpen(!open);
  };
  const status = waterStatus(paddy.now, ahead, floor, stage);
  const issues = (paddy.sensor?.issues ?? []).filter((i) => !i.startsWith('no reading'));
  return (
    <li className="ops-task">
      <button id={`paddy-${paddy.id}`} type="button" className="w-full text-left" aria-expanded={open} onClick={toggle}>
        <div className="flex items-center gap-2">
          <span className="text-[17px] font-bold">{paddy.id}</span>
          <span className="flex-1 text-[12px] text-(--ops-ink-3)">{stage}</span>
          <span className={`ops-chip ${TONE_CHIP[status.tone]}`}>{t(STATUS_KEY[status.code])}</span>
        </div>
        {plot?.crop_id && (
          <p className="break-words text-sm">
            {plot.crop_id === 'rice_lowland' ? (my ? 'လယ်စပါး' : 'Lowland rice') : plot.crop_id.replaceAll('_', ' ')}
          </p>
        )}
        {paddy.now !== undefined && (
          <p className="mt-1 text-[22px] font-bold tabular-nums">
            {`${paddy.now.toFixed(1)} cm`}
            {paddy.sigma_cm ? (
              <span className="text-[13px] font-medium text-(--ops-ink-3)"> ± {paddy.sigma_cm.toFixed(1)}</span>
            ) : null}
          </p>
        )}
        {(paddy.missing[0]?.reason || paddy.now != null) && (
          <p className="text-[12px] text-(--ops-ink-3)">
            {paddy.missing[0]?.reason ??
              (paddy.source === 'MEASURED' ? t('paddy.measured') : t('paddy.estimated'))}
          </p>
        )}
        {issues.length > 0 && (
          <p className="mt-1 text-[12px] text-(--ops-amber)">{t('paddy.sensor', { issues: issues.join('; ') })}</p>
        )}
      </button>
      {open && paddy.device_id && (
        <div className="mt-3">
          <TubeReadingForm deviceId={paddy.device_id} label={paddy.id} reporter={field.reporter} onQueue={field.add} />
        </div>
      )}
    </li>
  );
}

function BuyerView({ farmId }: { farmId: string }) {
  const [summary, setSummary] = useState<FarmSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getSummary(farmId)
      .then(setSummary)
      .catch((err: unknown) => setError(farmLoadProblem(farmId, err)));
  }, [farmId]);
  if (error)
    return (
      <p className="text-[13px] text-(--ops-red)" role="alert">
        {error}
      </p>
    );
  if (!summary) return <div className="ops-skeleton h-24" aria-busy />;
  const m = summary.monitoring;
  return (
    <div className="space-y-3">
      <section className="ops-task">
        <h4>Contract</h4>
        <p className="text-[13px]">
          {summary.contract.valid ? 'Valid' : 'Has errors'} · {summary.contract.standard ?? 'no standard'} ·{' '}
          {summary.contract.parcels} paddies, {summary.contract.area_ha === null ? 'area not known' : `${summary.contract.area_ha} ha`}
        </p>
        <p className="text-[12px] text-(--ops-ink-3)">
          {summary.contract.to_verify} thresholds still need a local source (TO VERIFY).
        </p>
      </section>
      {m && (
        <section className="ops-task">
          <h4>Field evidence</h4>
          <p className="text-[13px]">
            {m.model} of {m.paddies} paddies have a current water estimate; {m.unknown} unknown.
          </p>
          <p className="text-[12px] text-(--ops-ink-3)">
            {m.sensor_ok} healthy {m.sensor_ok === 1 ? 'sensor' : 'sensors'} · {m.scout_72h} scout{' '}
            {m.scout_72h === 1 ? 'reading' : 'readings'} in 72 h · satellite layer not connected
          </p>
        </section>
      )}
      <section className="ops-task">
        <h4>Work</h4>
        <p className="text-[13px]">
          {summary.work.scheduled} of {summary.work.tasks} tasks timed inside safe windows.
        </p>
        {summary.work.blocked.map((b) => (
          <p key={b.title} className="text-[12px] text-(--ops-red)">
            {b.title}: {blockedLabel(b.reason)}
          </p>
        ))}
        <p className="mt-1 text-[12px] text-(--ops-ink-3)">
          Proposals: {summary.proposals.open} open, {summary.proposals.approved} approved, {summary.proposals.rejected}{' '}
          rejected.
        </p>
        {summary.decisions && (
          <p className="mt-1 text-[12px] text-(--ops-ink-3)">
            Twin rehearsals: {summary.decisions.rehearsed} sealed before the decision, {summary.decisions.scored} scored
            against a later reading
            {summary.decisions.mean_abs_error_cm !== null
              ? ` (${summary.decisions.inside_band} inside the band, mean error ${summary.decisions.mean_abs_error_cm} cm)`
              : ''}
            .
          </p>
        )}
      </section>
      <section className="ops-task">
        <h4>Audit trail</h4>
        <p className="text-[13px]">
          Ledger {summary.ledger.valid ? 'verifies' : 'FAILED verification'} · {summary.ledger.entries} entries
        </p>
        <p className="text-[11px] font-mono break-all text-(--ops-ink-3)">{summary.ledger.head}</p>
      </section>
    </div>
  );
}

export const FieldApp: React.FC<{ farmId: string; restricted?: boolean }> = ({ farmId, restricted = false }) => {
  const t = useT();
  const [role, setRoleState] = useState<Role>(() => (restricted ? 'crew' : initialRole()));
  const roles = restricted
    ? ROLES.filter((r) => r.id === 'crew' || (r.id === 'manager' && activeSession()?.roles.includes('manager')))
    : ROLES;
  const [plan, setPlan] = useState<LivePlan | null>(null);
  const my = useLang() === 'my';
  const [plots, setPlots] = useState<CapturePlot[]>(() => (restricted && !navigator.onLine ? fieldPlots(farmId) : []));
  const [farmName, setFarmName] = useState(() => fieldFarmName(farmId));
  const [legacy, setLegacy] = useState<'held' | 'failed' | null>(null);
  useEffect(() => {
    if (!restricted) return;
    let active = true;
    void archiveLegacyQueue()
      .then((held) => {
        if (active && held) setLegacy('held');
      })
      .catch(() => {
        if (active) setLegacy('failed');
      });
    return () => {
      active = false;
    };
  }, [restricted]);
  const generation = useRef(0);
  const loadAbort = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    const attempt = ++generation.current;
    const isTransient = (err: unknown) =>
      err instanceof TypeError || ((err instanceof DOMException || err instanceof Error) && err.name === 'TimeoutError');

    if (restricted) {
      void request<{ farm_id: string; name?: string | null; plots: CapturePlot[] }>(
        '/api/v1/agriquill/contracts/' + encodeURIComponent(farmId) + '/capture?include_crop=true',
        { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) }
      )
        .then((out) => {
          if (attempt === generation.current && !controller.signal.aborted && out.farm_id === farmId) {
            setPlots(fieldPlots(farmId, out.plots, out.name));
            setFarmName(out.name ?? null);
          }
        })
        .catch((err: unknown) => {
          if (attempt !== generation.current || controller.signal.aborted) return;
          const status =
            typeof err === 'object' && err !== null && 'status' in err ? (err as { status: unknown }).status : null;
          if (status === 401 || status === 403 || status === 404) {
            setPlots(fieldPlots(farmId, []));
            setPlan(null);
          } else if (isTransient(err)) setPlots(fieldPlots(farmId));
        });
    }
    setLoading(true);
    planLive(farmId, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]))
      .then((out) => {
        if (attempt !== generation.current || controller.signal.aborted || out.farm_id !== farmId) return;
        setPlan(out);
        setError(out.status === 'OK' ? null : (out.missing[0]?.reason ?? 'live weather unavailable'));
      })
      .catch((err: unknown) => {
        if (attempt === generation.current && !controller.signal.aborted) {
          setPlan(null);
          setError(farmLoadProblem(farmId, err));
        }
      })
      .finally(() => {
        if (attempt === generation.current) setLoading(false);
      });
  }, [farmId, restricted]);

  useEffect(() => {
    load();
    window.addEventListener('online', load);
    window.addEventListener('offline', load);
    return () => {
      generation.current++;
      loadAbort.current?.abort();
      window.removeEventListener('online', load);
      window.removeEventListener('offline', load);
    };
  }, [load]);
  const field = useFarmField(farmId, load, false, restricted);
  const flood = useFlood(farmId, field.online);
  const weather = useFarmWeather(farmId, field.online);
  const paddies: LivePaddy[] = plan?.paddies ?? plots.map((plot) => ({ ...plot, missing: [] }));

  const step = nextStep(paddies, plan?.tasks ?? [], plan?.local_now, field.loggedDevices, plan?.status === 'OK');

  const setRole = (next: Role) => {
    setRoleState(next);
    try {
      localStorage.setItem(ROLE_KEY, next);
    } catch {
      return;
    }
  };

  const awd = numberAt(plan?.thresholds, 'awd_safe_depth_cm', -15);
  const flowering = numberAt(plan?.thresholds, 'flowering_min_depth_cm', 3);
  const today = plan?.local_now?.slice(0, 10);
  const todayTasks = (plan?.tasks ?? []).filter(
    (t) => t.schedule?.status !== 'advisory' && (t.schedule?.start?.slice(0, 10) === today || t.blocked_reason)
  );

  return (
    <main className="field-home min-h-screen bg-(--ops-haze) text-(--ops-ink)">
      <header className="field-header aq-sky-host">
        <Skyline fx={weather?.fx} />
        <div className="flex-1 min-w-0">
          {restricted ? (
            <>
              <h1 className="wrap-anywhere">{farmName ?? farmId}</h1>
              <p>{farmName ? farmId : t('app.title')}</p>
            </>
          ) : (
            <>
              <h1 className="truncate">{t('app.title')}</h1>
              <p className="truncate">{farmId}</p>
            </>
          )}
        </div>
        <span className="order-last basis-full flex items-center gap-2 tabular-nums text-sm" role="status">
          {field.online ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          {field.online ? t('net.online') : t('net.offline')}
          {field.rejected.length
            ? field.rejected.some(row => row.item.kind === 'decision')
              ? ` · ${my ? 'ပြန်စစ်ရန်' : 'Review needed'} (${field.rejected.length})`
              : ` · ${my ? 'ပြင်ရန်လိုသည်' : 'Needs correction'} (${field.rejected.length})`
            : field.queued > 0
            ? field.queued === field.pendingPhotos
              ? ` · ${my ? 'လက်ခံပြီး · ဓာတ်ပုံပို့ရန်ကျန်' : 'Accepted · Photos pending'} (${t('net.waiting', { n: field.queued })})`
              : ` · ${my ? 'ဖုန်းတွင်သိမ်းထား' : 'Saved locally'} (${t('net.waiting', { n: field.queued })})`
              : field.queueReady && field.online && !field.lastError && !field.held && !legacy
                ? ` · ${my ? 'ပို့ရန် မကျန်ပါ' : 'No pending uploads'}`
                : ''}
        </span>
        <SignOutButton className="ops-btn" />
        <button
          type="button"
          className="ops-btn is-icon"
          onClick={load}
          aria-label={t('action.refresh')}
          disabled={loading}
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <LanguagePicker />
      </header>
      {restricted && !field.online && fieldVerifiedAt() > 0 && (
        <p className="mb-3 text-sm" style={{ color: 'var(--ops-ink-3)' }}>
          {my ? 'နောက်ဆုံး အတည်ပြုချိန်' : 'Access last verified'}{' '}
          <time dateTime={new Date(fieldVerifiedAt()).toISOString()}>
            {new Date(fieldVerifiedAt()).toLocaleString(my ? 'my-MM' : 'en-GB')}
          </time>
        </p>
      )}

      {field.held > 0 && (
        <p role="status" className="ops-task tabular-nums">
          {my
            ? 'ယခင်ချိတ်ဆက်မှုမှ မှတ်တမ်းများကို မပို့ဘဲ သိမ်းထားသည်။ တာဝန်ခံနှင့် စစ်ဆေးပါ။'
            : 'Earlier assignment entries held for review. Contact your farm administrator.'}{' '}
          ({field.held})
        </p>
      )}
      {field.pendingPhotos > 0 && field.queued !== field.pendingPhotos && (
        <p role="status" className="tabular-nums">
          {my ? 'ပို့ရန်ကျန်သည့် ဓာတ်ပုံ' : 'Photos pending'} · {field.pendingPhotos}
        </p>
      )}
      {legacy === 'failed' && (
        <p role="alert">
          {my
            ? 'ယခင်မှတ်တမ်းများကို မကူးယူနိုင်ပါ။ မူလမှတ်တမ်းများ မဖျက်ပါနှင့်။'
            : 'Older entries could not be archived. Keep the original data and reopen to retry.'}
        </p>
      )}
      {legacy === 'held' && (
        <p role="status">
          {my
            ? 'ယခင်မှတ်တမ်းများကို စစ်ဆေးရန် လယ်ယာတာဝန်ခံကို ဆက်သွယ်ပါ။'
            : 'Older unsent entries need an ownership check. They remain on this device. Contact your farm administrator.'}
        </p>
      )}
      {restricted && plots.length > 0 && !plan?.paddies && (
        <p role="status" className="mb-3 text-sm text-(--ops-ink-2)">
          {my ? 'ဖတ်ချက်များ မှတ်နိုင်ပါသည်။ ယနေ့ ရာသီဥတုနှင့် လုပ်ငန်းစဉ် မရသေးပါ။' : 'You can write down readings. Today’s weather and plan are not available yet.'}
        </p>
      )}

      {roles.length > 1 && (
        <nav className="flex gap-2 mb-4" aria-label={t('role.nav')}>
          {roles.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`ops-btn justify-center py-3 ${role === id ? 'is-primary' : ''}`}
              aria-pressed={role === id}
              onClick={() => setRole(id)}
            >
              <Icon className="w-4 h-4" /> {t(label)}
            </button>
          ))}
        </nav>
      )}

      {!restricted && role !== 'buyer' && (
        <label className="block mb-3 text-[13px] text-(--ops-ink-2)">
          {t('field.name')}
          <input
            className="ops-input mt-1 text-[16px]"
            type="text"
            autoComplete="name"
            maxLength={80}
            value={field.reporter}
            onChange={(e) => field.setReporter(e.target.value)}
          />
        </label>
      )}
      {!restricted && role !== 'buyer' && (
        <AccessCodeField
          className="block mb-3 text-[13px] text-(--ops-ink-2)"
          inputClassName="ops-input mt-1 text-[16px]"
        />
      )}

      {error && role !== 'buyer' && !(restricted && plots.length > 0 && !plan?.paddies) && (
        <p className="mb-3 text-[13px] text-(--ops-amber)" role="status">
          {plan
            ? my
              ? `မိုးလေဝသခန့်မှန်းချက် မရပါ — မှတ်တမ်းဆက်တင်နိုင်သည် (${error})`
              : `Forecast unavailable — field capture stays active (${error})`
            : error}
        </p>
      )}
      {field.lastError && field.queued > 0 && (
        <div className="ops-task mb-3 text-sm text-(--ops-ink)" role="status">
          {/failed to fetch|network|timeout|timed out|load failed/i.test(field.lastError)
            ? my
              ? 'လက်ခံရရှိကြောင်း အတည်ပြုချက် မရသေးပါ။ ထပ်မဖြည့်ဘဲ ပြန်ပို့ပါ။'
              : 'Confirmation is still pending. Retry here without entering the reading again.'
            : t('send.notSent', { error: field.lastError })}
          <button type="button" className="ops-btn mt-2 w-full" onClick={() => void field.flush()}>
            {t('send.retry')}
          </button>
        </div>
      )}
      {field.rejected.map((row) => {
        const item = row.item;
        if (item.kind === 'decision') return <DecisionReview key={row.key} field={field} row={row} />;
        const values = item.kind === 'reading' ? Object.entries(item.body.values) : [];
        return (
          <section key={row.key} className="ops-task mb-3">
            <p className="text-[13px] text-(--ops-red)" role="alert">
              {t('send.rejected', { reason: (row.issue ?? '').replaceAll('wind_ms', t('tube.wind')).replaceAll('water_depth_cm', t('tube.depth')) })}
            </p>
            {item.kind === 'reading' && values.length > 0 && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  void field.correct(row, Object.fromEntries(values.map(([key]) => [key, Number(data.get(key))])));
                }}
              >
                <p>
                  {item.body.device_id} · {new Date(item.body.observed_at).toLocaleString()}
                </p>
                {values.map(([key, value]) => (
                  <label className="block my-2" key={key}>
                    {key === 'wind_ms' ? t('tube.wind') : key === 'water_depth_cm' ? t('tube.depth') : key}
                    <input className="ops-input" name={key} type="number" required step="any" defaultValue={value} />
                  </label>
                ))}
                <button className="ops-btn" type="submit">
                  {my ? 'ပြင်ဆင်ပြီး ထပ်ပို့ရန်' : 'Retry corrected fields'}
                </button>
              </form>
            )}
          </section>
        );
      })}

      {role === 'crew' && (
        <>
          {flood && isFloodWarning(flood) && <FloodCard outlook={flood} weather={weather} />}
          <RequestNotice field={field} onOpen={roles.some(({ id }) => id === 'manager') ? () => setRole('manager') : undefined} />
          {step && <NextStepCard step={step} />}
          <h2 className="ops-eyebrow mb-2">{t('crew.paddies')}</h2>
          <ul className="space-y-2 mb-4">
            {paddies.map((p) => {
              const stage = p.stage ?? '';
              const plot = plots.find(row => row.id === p.id && row.device_id === p.device_id);
              return (
                <PaddyCard
                  key={JSON.stringify([farmId, p.id, p.device_id, plot?.crop_id])}
                  farmId={farmId}
                  plot={plot}
                  paddy={p}
                  stage={stage}
                  floor={stage === 'Flowering' ? flowering : awd}
                  ahead={plan?.forecast_series?.[p.id]?.p50}
                  field={field}
                />
              );
            })}
          </ul>
          <h2 className="ops-eyebrow mb-2">{t('crew.today')}</h2>
          <ul className="space-y-2 mb-4">
            {todayTasks.length ? (
              todayTasks.map((t) => <TaskLine key={t.id} task={t} field={field} />)
            ) : (
              <li className="text-[13px] text-(--ops-ink-3)">
                {plan?.status === 'OK'
                  ? t('crew.noWork')
                  : my
                    ? 'ယနေ့လုပ်ငန်းစာရင်း မရနိုင်ပါ။'
                    : 'Today’s tasks are unavailable.'}
              </li>
            )}
          </ul>
          {flood && !isFloodWarning(flood) && <FloodCard outlook={flood} weather={weather} />}
          {(plan?.herds ?? []).length > 0 && (
            <>
              <h2 className="ops-eyebrow mb-2">{t('crew.animals')}</h2>
              <div className="mb-4">
                <HerdPanel
                  farmId={farmId}
                  herds={plan?.herds ?? []}
                  paddyIds={(plan?.paddies ?? []).map((p) => p.id)}
                  reporter={field.reporter}
                  canAdd={false}
                  onQueue={field.add}
                  onChanged={load}
                />
              </div>
            </>
          )}
        </>
      )}

      {role === 'manager' && (
        <>
          <FollowupList field={field} />
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="ops-eyebrow">{t('mgr.proposals')}</h2>
            <button type="button" className="ops-btn" onClick={() => void field.watch()} disabled={field.watching}>
              {field.watching ? t('mgr.checking') : t('mgr.check')}
            </button>
          </div>
          {field.watchError && (
            <p className="text-[12px] text-(--ops-red)" role="alert">
              {field.watchError}
            </p>
          )}
          <ProposalList
            proposals={field.proposals}
            reporter={field.reporter}
            pendingIds={field.pendingIds}
            onQueue={field.add}
          />
          <h2 className="ops-eyebrow mt-4 mb-2">{t('mgr.animals')}</h2>
          <HerdPanel
            farmId={farmId}
            herds={plan?.herds ?? []}
            paddyIds={(plan?.paddies ?? []).map((p) => p.id)}
            reporter={field.reporter}
            canAdd
            onQueue={field.add}
            onChanged={load}
          />
          <h2 className="ops-eyebrow mt-4 mb-2">{t('mgr.schedule')}</h2>
          <ul className="space-y-2">
            {(plan?.tasks ?? [])
              .filter((t) => t.schedule?.status !== 'advisory')
              .map((t) => (
                <TaskLine key={t.id} task={t} />
              ))}
          </ul>
        </>
      )}

      {role === 'buyer' && <BuyerView farmId={farmId} />}

      <p className="mt-6 text-[11px] text-(--ops-ink-3)">
        {t('footer.note', { provider: plan?.weather?.source.provider ?? t('footer.noWeather') })}
      </p>
    </main>
  );
};
