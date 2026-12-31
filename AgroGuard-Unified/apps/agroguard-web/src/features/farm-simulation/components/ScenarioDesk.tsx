import React, { useEffect, useState, useRef } from 'react';
import { Check } from 'lucide-react';
import { getContract, listContracts } from '../lib/api';
import { getFarmMap } from '../lib/farmmap/farmMapData';
import { fromExample, fromOwn, type FarmTarget } from '../lib/farmview/farmTarget';
import { resolveField, type Bookmark, type ScenarioContext } from '../lib/scenario';
import { draftStorage, latestDraft, removeDraft, type DraftEntry } from '../lib/comparisonDraft';
import { activeSession } from '../lib/session';
import { useLang } from '../lib/i18n';
import { INITIAL_AI_AGENTS } from '../lib/agents/agentSystem';
import { CropArt } from './CropArt';
import { Hybrid } from './Hybrid';
import { RegionalRecords, type Benchmark } from './RegionalRecords';
import { WaterReplay } from './WaterReplay';
import { FleetReplay } from './FleetReplay';
import { Conditions } from './Conditions';
import { FieldMonitoring } from './FieldMonitoring';
import { LotEvidence } from './LotEvidence';
import './scenario-desk.css';

type Case = {
  seed: boolean;
  context: ScenarioContext;
  target: FarmTarget;
  checked: string;
  fromMap: boolean;
};
export function useCaseSelection() {
  const [current, set] = useState<Case | null>(null);
  const my = useLang() === 'my';
  const [asked, ask] = useState<Bookmark | null>(null);
  const [error, fail] = useState('');
  const [pending, wait] = useState(false);
  const dirty = useRef(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function discard() {
    if (current) removeDraft(draftStorage(), activeSession()?.account, current.context);
  }
  async function select(mark: Bookmark | null, manual = false, latest = false) {
    if (
      manual &&
      current &&
      dirty.current &&
      !window.confirm(
        my
          ? 'သိမ်းမထားသော သရုပ်ပြအချက်အလက်များ ဖျက်မလား။'
          : 'Discard this simulation and its unsaved inputs?',
      )
    )
      return;
    if (manual && dirty.current) discard();
    request.current?.abort();
    const ctrl = (request.current = new AbortController());
    fail('');
    ask(mark);
    if (!mark) {
      dirty.current = false;
      set(null);
      wait(false);
      return;
    }
    const retain =
      !manual &&
      current?.context.parcel_id === mark.field &&
      current.target.id === mark.id &&
      current.target.kind === mark.kind &&
      current.target.contract === mark.contract;
    if (!retain) {
      dirty.current = false;
      set(null);
    }
    wait(true);
    let chosen = mark;
    try {
      let seed = false;
      let target: FarmTarget | null = null;
      if (mark.kind === 'example') {
        const farm = getFarmMap().farmById[mark.id];
        if (farm) target = fromExample(farm, mark.field);
      } else {
        const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]);
        const listing = await listContracts(signal);
        const permitted = listing.contracts.filter(
          (c) => c.farm_id === mark.id && c.valid && c.scenario_access === true,
        );
        if (permitted.length !== 1) throw Error();
        seed = permitted[0].seed !== false;
        const row = await getContract(mark.id, signal);
        if (
          row.farm_id === mark.id &&
          row.is_valid &&
          row.contract &&
          (latest || row.sha256 === mark.contract)
        ) {
          chosen = { ...mark, contract: row.sha256 };
          target = fromOwn(row.farm_id, row.contract, mark.field);
          if (target) {
            target.contract = row.sha256;
            for (const field of target.fields) {
              const matches = row.contract.parcels.filter((p) => p.id === field.id);
              if (matches.length !== 1) throw Error();
              field.crop = matches[0].crop_id || field.crop;
            }
          }
        }
      }
      if (ctrl.signal.aborted) return;
      const context = target && resolveField(chosen, target);
      if (!target || !context) throw Error();
      set({
        seed,
        fromMap: retain ? current.fromMap : !manual,
        context: retain ? current.context : context,
        target,
        checked: new Date().toISOString(),
      });
    } catch {
      if (!ctrl.signal.aborted) {
        set(null);
        fail(
          mark.field
            ? my
              ? mark.id + ' / ' + mark.field + ' ကို မဖွင့်နိုင်ပါ သို့မဟုတ် ပြောင်းလဲသွားပါပြီ။ လယ်ကွက် ပြန်ရွေးပါ။'
              : mark.id + ' / ' + mark.field + ' is unavailable or has changed. Choose a field again.'
            : my
              ? mark.id + ' တွင် မြေပုံဆွဲထားသော လယ်ကွက် မရှိသေး၍ ဤနေရာတွင် မဖွင့်နိုင်ပါ။ အခြားလယ်ကွက် ရွေးပါ။'
              : mark.id + ' has no mapped field, so it cannot open here. Choose another field.',
        );
      }
    } finally {
      if (!ctrl.signal.aborted) wait(false);
    }
  }
  function resume({ scope }: DraftEntry) {
    return select(
      {
        kind: scope.mode === 'example' ? 'example' : 'own',
        id: scope.farm_id,
        field: scope.parcel_id,
        contract: scope.contract_hash ?? undefined,
      },
      false,
      true,
    );
  }
  return { current, asked, select, resume, discard, error, pending, dirty };
}

type Props = {
  view: string;
  selection: string;
  go: (
    dest: 'agents' | 'knowledge' | 'workflows' | 'agronomy' | 'tests',
    selection: string,
  ) => void;
  field: ReturnType<typeof useCaseSelection>;
};
export function ScenarioDesk({ view, selection, go, field }: Props) {
  const my = useLang() === 'my';
  const t = (en: string, mm: string) => (my ? mm : en);
  const [choices, setChoices] = useState<Bookmark[]>([]);
  const [message, info] = useState('');
  const [loaded, load] = useState<string>();
  const [chosen, preview] = useState<{ row: Benchmark; scope: string | undefined } | null>(null);
  const { current, select, error, pending } = field;
  const [, refreshDraft] = useState(0);
  const unfinished = current || pending ? null : latestDraft(draftStorage(), activeSession()?.account);
  const region = view === 'vault' && !selection;
  const lots = view === 'vault' && selection === 'lots';
  const hybrid = view === 'workflow' && !selection;
  const fleet = view === 'workflow' && selection === 'fleet';
  const water = view === 'workflow' && selection === 'water';
  const crew = INITIAL_AI_AGENTS.find((member) => member.id === selection);
  const monitoring =
    view === 'agents' && selection === 'monitor' && current?.context.mode === 'authorized';
  const agents = view === 'agents' && (!selection || current?.context.mode !== 'authorized');
  const conditions = view === 'agronomy' && !selection;
  const tests = view === 'tests' && selection === 'replay';
  const visible =
    monitoring || region || lots || hybrid || fleet || water || agents || conditions || tests;
  const shown =
    visible || ['editor', 'workflow', 'vault', 'agents', 'tests', 'agronomy'].includes(view);
  const browse = () => go('knowledge', '');
  const work = (part: string) => go('workflows', part);
  const picker = useRef<HTMLDetailsElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (region) load(current?.context.scenario_id ?? 'browse');
  }, [region, current?.context.scenario_id]);
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
    if (picker.current) picker.current.open = false;
  }, [view, selection, current?.context.scenario_id]);
  const scope = current?.context.scenario_id;
  const benchmark = chosen && (!chosen.scope || chosen.scope === scope) ? chosen.row : null;
  useEffect(() => {
    if (chosen && scope && !chosen.scope) preview({ ...chosen, scope });
    else if (chosen?.scope && chosen.scope !== scope) preview(null);
  }, [chosen, scope]);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    abort.current?.abort();
    setChoices([]);
    info('');
    return () => abort.current?.abort();
  }, [view, scope]);
  async function list() {
    abort.current?.abort();
    const ctrl = (abort.current = new AbortController());
    info(t('Checking access…', 'စစ်ဆေးနေသည်'));
    setChoices([]);
    try {
      const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]);
      const result = await listContracts(signal);
      const rows = result.contracts.filter((r) => r.valid && r.scenario_access === true);
      const options: Bookmark[] = [];
      let cursor = 0;
      let completed = 0;
      const worker = async () => {
        while (!signal.aborted && cursor < rows.length) {
          const row = rows[cursor++];
          try {
            const item = await getContract(row.farm_id, signal);
            if (!item.is_valid || item.farm_id !== row.farm_id || !item.contract) continue;
            for (const p of item.contract.parcels)
              if ((p.boundary?.length ?? 0) >= 3)
                options.push({ kind: 'own', id: row.farm_id, field: p.id, contract: item.sha256 });
            completed++;
          } catch {
            if (signal.aborted) return;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(rows.length, 4) }, worker));
      if (!ctrl.signal.aborted) {
        setChoices(
          options.sort((a, b) => a.id.localeCompare(b.id) || a.field.localeCompare(b.field)),
        );
        info(
          completed < rows.length
            ? completed +
                '/' +
                rows.length +
                ' ' +
                t('farms checked. Reload to retry.', 'စစ်ပြီး။ ပြန်စမ်းပါ။')
            : options.length
              ? ''
              : t('No mapped parcels with simulation access.', 'မြေပုံပါ လယ်ကွက်မရှိပါ'),
        );
      }
    } catch {
      if (!ctrl.signal.aborted) info(t('Unable to load fields. Retry.', 'ပြန်စမ်းပါ'));
    }
  }
  const tabs: Record<string, string[][]> = {
    workflow: [
      ['', 'Hybrid farming', 'ပေါင်းစပ်စိုက်ပျိုးရေး'],
      ['water', 'Water', 'ရေ'],
      ['fleet', 'Fleet', 'ဒရုန်း'],
      ['equipment', 'Equipment', 'စက်ပစ္စည်း'],
      ['calendar', 'Calendar', 'ပြက္ခဒိန်'],
    ],
    agronomy: [
      ['', 'Conditions', 'အခြေအနေ'],
      ['tools', 'Crop & leaf tools', 'သီးနှံနှင့် အရွက်'],
    ],
    vault: [
      ['', 'Regional records', 'ဒေသမှတ်တမ်း'],
      ['lots', 'Harvest lots', 'ရိတ်သိမ်းမှု'],
      ['profile', 'Notes', 'မှတ်စု'],
    ],
    tests: [
      ['', 'Draft checks', 'စစ်ဆေးရန်'],
      ['replay', 'Replay evidence', 'သရုပ်ပြမှတ်တမ်း'],
    ],
    agents: [
      ['', 'Alerts', 'သတိပေးချက်'],
      ...(current?.context.mode === 'authorized'
        ? [
            ['monitor', 'Field evidence', 'လယ်ကွက် အချက်အလက်'],
            ['tools', 'Farm proposals', 'အဆိုပြုချက်'],
          ]
        : []),
    ],
  };
  const destinations = {
    workflow: 'workflows',
    vault: 'knowledge',
    agents: 'agents',
    tests: 'tests',
    agronomy: 'agronomy',
  } as const;
  return (
    <>
      {shown && (
        <div className="aq-case">
          <details ref={picker}>
            <summary>
              {current ? (
                <>
                  <CropArt crop={current.context.crop_id} />{' '}
                  {current.context.mode === 'example'
                    ? t('Example', 'နမူနာ')
                    : current.seed
                      ? t('Demo contract', 'နမူနာစာချုပ်')
                      : t('Contract', 'စာချုပ်')}{' '}
                  · {current.target.label} / {current.context.parcel_id}
                </>
              ) : (
                t('Choose a field', 'လယ်ကွက်ရွေးပါ')
              )}
            </summary>
            <div className="wb-tools">
              <button
                className="wb-button"
                onClick={() =>
                  select({ kind: 'example', id: 'AQ-MM-0062', field: 'AQ-MM-0062-F02' }, true)
                }
              >
                {t('Try Shwebo · Field 2', 'ရွှေဘို · လယ်ကွက် ၂')}
              </button>
              {current && (
                <button
                  className="wb-button"
                  onClick={() =>
                    select({ kind: 'example', id: 'AQ-MM-0001', field: 'AQ-MM-0001-F01' }, true)
                  }
                >
                  {t('Try Maubin paddy', 'မအူပင် စပါးနမူနာ')}
                </button>
              )}
              <button className="wb-button" onClick={list}>
                {t('Load contract fields', 'စာချုပ်လယ်ကွက်များ')}
              </button>
              {message}
              {choices.map((m) => (
                <button
                  className="wb-button"
                  key={JSON.stringify(m)}
                  onClick={() => select(m, true)}
                >
                  {m.id} / {m.field}
                </button>
              ))}
            </div>
          </details>
          {!current && !pending && (
            <button
              className="wb-button"
              onClick={() =>
                select({ kind: 'example', id: 'AQ-MM-0001', field: 'AQ-MM-0001-F01' }, true)
              }
            >
              <CropArt crop="rice" /> {t('Try Maubin paddy', 'မအူပင် စပါးနမူနာ')}
            </button>
          )}
          {unfinished && (
            <div className="aq-draft-offer" data-draft-offer>
              <span>
                {t('Unfinished comparison', 'မပြီးသေးသော နှိုင်းယှဉ်မှု')} · {unfinished.scope.farm_id} /{' '}
                {unfinished.scope.parcel_id}
              </span>
              <button
                className="wb-button"
                onClick={() => {
                  work('');
                  void field.resume(unfinished);
                }}
              >
                {t('Open and review', 'ဖွင့်၍ စစ်ဆေးရန်')}
              </button>
              <button
                className="wb-button"
                onClick={() => {
                  removeDraft(draftStorage(), activeSession()?.account, unfinished.scope);
                  refreshDraft((n) => n + 1);
                }}
              >
                {t('Discard draft', 'မူကြမ်း ဖျက်ရန်')}
              </button>
            </div>
          )}
          {error && <span role="alert">{error}</span>}
          {pending && <span role="status">{t('Checking field…', 'စစ်ဆေးနေသည်')}</span>}
          <nav>
            {tabs[view]?.map(([key, en, mm]) => (
              <button
                key={key}
                aria-pressed={key === selection}
                onClick={() => go(destinations[view as keyof typeof destinations], key)}
              >
                {key === selection && <Check size={15} strokeWidth={2.4} aria-hidden />}
                {t(en, mm)}
              </button>
            ))}
          </nav>
        </div>
      )}
      <div
        className="aq-case-body"
        ref={scroll}
        onChangeCapture={() => {
          if (current && !region) field.dirty.current = true;
        }}
        onClickCapture={(event) => {
          if (current && (event.target as HTMLElement).closest('[data-scenario-edit] button'))
            field.dirty.current = true;
        }}
        hidden={!visible || pending}
      >
        {agents && crew && (
          <p>
            <strong>{crew.name}</strong> · {crew.mission} ·{' '}
            {t(
              'Role description only. Select a contract field for proposals.',
              'အဆိုပြုချက်အတွက် စာချုပ်လယ်ကွက် ရွေးပါ။',
            )}
          </p>
        )}
        {!current && !region && visible && (
          <p>
            {t(
              'Select a field above or open an example to start a simulation.',
              'အထက်မှ လယ်ကွက် သို့မဟုတ် နမူနာကို ရွေးပါ။',
            )}
          </p>
        )}
        {loaded && loaded === (scope ?? 'browse') && (
          <div hidden={!region}>
            <RegionalRecords
              key={loaded}
              initialRegion={current?.context.region_id}
              initialCrop={current?.context.crop_id}
              onCompare={(row) => {
                preview({ row, scope });
                work('');
              }}
            />
          </div>
        )}
        {current && (
          <React.Fragment key={current.context.scenario_id}>
            {monitoring && !pending && <FieldMonitoring target={current.target} />}
            <div hidden={!hybrid}>
              <Hybrid context={current.context} benchmark={benchmark} onBrowse={browse} />
            </div>
            <div hidden={!agents && !water && !tests} data-scenario-edit>
              <WaterReplay
                context={current.context}
                view={tests ? 'tests' : water ? 'water' : 'agents'}
                onWater={() => work('water')}
                onRegion={browse}
              />
            </div>
            <div hidden={!fleet} data-scenario-edit>
              <FleetReplay target={current.target} active={fleet && !pending} />
            </div>
            <div hidden={!conditions}>
              <Conditions
                active={conditions && !pending}
                context={current.context}
                target={current.target}
              />
            </div>
            {lots &&
              !pending &&
              (current.context.mode === 'authorized' && !current.seed ? (
                <LotEvidence farmId={current.target.id} />
              ) : (
                <p>
                  {t('Example fields have no measured lots.', 'နမူနာတွင် တိုင်းတာမှတ်တမ်းမရှိပါ။')}
                </p>
              ))}
          </React.Fragment>
        )}
      </div>
    </>
  );
}
