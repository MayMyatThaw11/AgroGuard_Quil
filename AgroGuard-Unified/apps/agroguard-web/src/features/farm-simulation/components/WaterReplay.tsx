import { useEffect, useReducer, useRef } from 'react';
import { request } from '../lib/api';
import { ApiError } from '../lib/apiError';
import { useLang } from '../lib/i18n';
import type { ScenarioContext } from '../lib/scenario';
import {
  followUpComparison,
  initialReplay,
  projection,
  ready,
  replay,
  type Fault,
  type Rehearsal,
} from '../lib/waterReplay';

interface Props {
  context: ScenarioContext;
  view: 'agents' | 'water' | 'tests';
  onWater: () => void;
  onRegion: () => void;
}

export function WaterReplay(props: Props) {
  return <Episode key={JSON.stringify(props.context)} {...props} />;
}

function Episode({ context, view, onWater, onRegion }: Props) {
  const lang = useLang();
  const t = (en: string, my: string) => (lang === 'my' ? my : en);
  const faults = {
    stale: t('Expired reading', 'အချိန်လွန် အချက်အလက်'),
    disconnected: t('Sensor disconnected', 'အာရုံခံကိရိယာ ချိတ်ဆက်မှု ပြတ်နေသည်'),
    missing: t('Missing reading', 'အချက်အလက်မရှိ'),
    duplicate: t('Duplicate reading', 'ထပ်နေသော အချက်အလက်'),
    future: t('Future timestamp', 'အနာဂတ်အချိန်'),
    uncalibrated: t('Calibration unknown', 'ချိန်ညှိမှု မသိရ'),
  };
  const [state, send] = useReducer(replay, initialReplay);
  const { revision, decision, fault, result, busy, error } = state;
  const comparison = followUpComparison(state);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const run = async () => {
    if (!ready(state)) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    send({ type: 'start' });
    try {
      const response = await request<Rehearsal>('/api/v1/agriquill/simulations/water', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          context,
          revision,
          origin: 'replay',
          days: projection,
          action_day: 0,
          area_ha: +state.area,
          target_cm: +state.target,
          floor_cm: -15,
        }),
      });
      if (
        response.revision !== revision ||
        response.simulated !== true ||
        response.actuated !== false ||
        !Number.isFinite(response.water_m3) ||
        !response.next_day_forecasts ||
        !(['hold', 'act'] as const).every((choice) => {
          const forecast = response.next_day_forecasts?.[choice];
          return (
            forecast?.date === projection[1].date &&
            forecast.sequence === 2 &&
            forecast.source === 'replay-preset-v1' &&
            Number.isFinite(forecast.p50_cm) &&
            forecast.p50_cm === response.branches[choice].p50[1]
          );
        }) ||
        ![response.branches.hold, response.branches.act, response.branches.dry].every(
          (branch) => branch.p50.length === projection.length && branch.p50.every(Number.isFinite),
        )
      ) {
        throw new Error('Invalid projection');
      }
      send({ type: 'result', result: response });
    } catch (e) {
      send({
        type: 'fail',
        revision,
        denied: e instanceof ApiError && [401, 403, 409].includes(e.status),
      });
    } finally {
      clearTimeout(timeout);
    }
  };

  const hold = t('Hold', 'စောင့်ပါ');
  const act = t('Add water', 'ရေထည့်ပါ');
  const inspect = t('Inspect sensor', 'အာရုံခံကိရိယာ စစ်ပါ');
  if (context.crop_id !== 'paddy')
    return (
      <p>
        {t(
          'The water tube replay requires a paddy field. Use Agronomy for weather and water planning.',
          'ရေပြွန်သရုပ်ပြရန် စပါးလယ်ကွက် ရွေးပါ။',
        )}
      </p>
    );
  return (
    <section
      className="wb-proposal"
      style={{ display: 'grid', gap: 12, lineHeight: 1.7, overflowWrap: 'anywhere' }}
    >
      <header>
        <small>
          {t(
            'Simulated water tube · No equipment control',
            'ရေပြွန်သရုပ်ပြ · စက်ကို မထိန်းချုပ်ပါ',
          )}{' '}
          · {context.parcel_id}
        </small>
        <h2 aria-live="polite" data-tone={fault ? 'warning' : undefined}>
          {fault
            ? faults[fault]
            : state.followUp
              ? t('Follow-up received', 'နောက်ဆက်တွဲ ရရှိသည်')
              : decision
                ? t('Decision recorded', 'ဆုံးဖြတ်ချက် မှတ်တမ်းတင်ပြီး')
                : t('Water below the scenario floor', 'သတ်မှတ်ရေမျက်နှာပြင်အောက် ရောက်နေသည်')}
        </h2>
        <small>
          2026-10-15 · 08:00 MMT + {state.minute} min · v{revision}
        </small>
      </header>
      {fault && (
        <p>
          {fault === 'stale' && `05:00 MMT · ${180 + state.minute} min · `}
          {t('Inspection and a new reading required.', 'စစ်ဆေးပြီး အသစ်ထပ်တိုင်းပါ။')}
        </p>
      )}
      {!fault && (
        <p className="tabular-nums">
          {t('New reading', 'တိုင်းတာချက်သစ်')} #{state.reading} · −16 cm ·{' '}
          {t('Floor', 'အနိမ့်ဆုံး')} −15 cm (
          {t(
            'IRRI AWD safe-drying threshold below soil surface; 0 cm = soil surface',
            'IRRI AWD မြေမျက်နှာပြင် (0 cm) အောက် ဘေးကင်းခြောက်သွေ့မှု စံအနက်',
          )}
          ) · {t('Demo rule v1', 'သရုပ်ပြ စည်းမျဉ်း v1')}
        </p>
      )}
      {view !== 'tests' && !decision && (
        <>
          {fault ? (
            state.inspected ? (
              <button className="wb-primary" onClick={() => send({ type: 'restore' })}>
                {t('Restore with a new reading', 'အသစ်တိုင်းပြီး ပြန်ချိတ်ပါ')}
              </button>
            ) : (
              <button className="wb-primary" onClick={() => send({ type: 'inspect' })}>
                {inspect}
              </button>
            )
          ) : !state.acknowledged ? (
            <button className="wb-primary" onClick={() => send({ type: 'ack' })}>
              {t('Acknowledge alert', 'သတိပေးချက် လက်ခံပါ')}
            </button>
          ) : (
            view === 'agents' && (
              <button className="wb-primary" onClick={onWater}>
                {t('Rehearse response', 'တုံ့ပြန်မှု လေ့ကျင့်ပါ')}
              </button>
            )
          )}
          <details>
            <summary>{t('Test sensor failure', 'အာရုံခံကိရိယာ ပျက်ကွက်မှု စမ်းပါ')}</summary>
            <div className="wb-tools">
              {(Object.keys(faults) as Fault[]).map((key) => (
                <button
                  className="wb-button"
                  key={key}
                  onClick={() => {
                    pending.current?.abort();
                    send({ type: 'fault', fault: key });
                  }}
                >
                  {faults[key]}
                </button>
              ))}
            </div>
          </details>
        </>
      )}
      {view === 'water' && state.acknowledged && !decision && (
        <>
          <div className="wb-tools">
            {(['area', 'target'] as const).map((key) => (
              <label key={key}>
                {key === 'area'
                  ? t('Assumed area (ha)', 'ယူဆဧရိယာ (ha)')
                  : t('Target depth (cm)', 'ရည်မှန်းရေအနက် (cm)')}
                <input
                  className="wb-button"
                  style={{ width: '100%' }}
                  type="number"
                  step="any"
                  disabled={busy || error === 'denied'}
                  value={state[key]}
                  onChange={(e) => send({ type: 'edit', key, value: e.target.value })}
                />
              </label>
            ))}
          </div>
          <small>
            {t('Preset median depths', 'နမူနာ အလယ်တန်ဖိုး')} −16 / −17 / −18 cm (±1) ·{' '}
            {t('Rain', 'မိုးရေ')} 0 / 10 / 5 mm
          </small>
          {!busy && !ready(state) && !error && <p>0 &lt; ha ≤ 1,000,000 · −15 &lt; cm ≤ 500</p>}
          <button disabled={!ready(state)} className="wb-primary" onClick={run}>
            {busy ? '…' : t('Compare three days', 'သုံးရက်စာ နှိုင်းယှဉ်ပါ')}
          </button>
        </>
      )}
      {error && (
        <p role="alert">
          {error === 'denied'
            ? t(
                'Recheck field access and revision.',
                'လယ်ကွက် ခွင့်ပြုချက်နှင့် မူကွဲကို ပြန်စစ်ပါ။',
              )
            : t('Cannot calculate. Check service and retry.', 'တွက်ချက်၍ မရပါ။ ပြန်စမ်းပါ။')}
        </p>
      )}
      {result && (
        <>
          <strong className="tabular-nums">
            {result.model_version} · v{result.revision} · {t('Add water scenario', 'ရေထည့်သရုပ်ပြ')}{' '}
            {result.water_m3} m³ ·{' '}
            {t(
              'Net refill assumption (excludes percolation, seepage, and conveyance losses)',
              'အသားတင် ရေဖြည့်ယူဆချက် (စိမ့်ဝင်နှင့် ရေပို့ဆုံးရှုံးမှု မပါဝင်ပါ)',
            )}
          </strong>
          {(result.revision !== revision || error) && (
            <p>{t('Previous result only', 'ယခင်ရလဒ်သာ')}</p>
          )}
          <dl className="wb-facts tabular-nums">
            {(['hold', 'act', 'dry'] as const).map((key) => (
              <div key={key}>
                <dt>
                  {key === 'hold'
                    ? hold
                    : key === 'act'
                      ? act
                      : t('Add without rain', 'မိုးမရွာဘဲ ရေထည့်')}
                </dt>
                <dd>{result.branches[key].p50.join(' → ')} cm</dd>
              </div>
            ))}
          </dl>
          {view === 'water' && !decision && !busy && !error && result.revision === revision && (
            <div className="wb-tools">
              {(['hold', 'act'] as const).map((choice) => (
                <button
                  className="wb-button"
                  key={choice}
                  onClick={() => send({ type: 'decide', decision: choice })}
                >
                  {t('Record simulation', 'သရုပ်ပြ မှတ်တမ်းတင်ပါ')} ·{' '}
                  {choice === 'hold' ? hold : act}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {decision && (
        <>
          <p>
            {t('Local operator', 'အသုံးပြုသူ')} · #{state.reading} · v{revision} ·{' '}
            {decision === 'hold' ? hold : act} · {state.area} ha
            {decision === 'act' && (
              <>
                {' '}
                · {t('Target', 'ရည်မှန်းချက်')} {state.target} cm
              </>
            )}
          </p>
          {state.followUp ? (
            <section className="aq-follow-up" role="status">
              <strong>{t('Next day · Preset reading', 'နောက်တစ်နေ့ · နမူနာသာ ဖြစ်သည်')}</strong>
              {comparison ? (
                <>
                  <p>
                    {comparison.date} · 08:00 MMT · {comparison.source} · #{comparison.sequence}
                  </p>
                  <dl className="aq-measures tabular-nums">
                    <div>
                      <dt>
                        {t('Forecast', 'ခန့်မှန်းချက်')} · {decision === 'hold' ? hold : act}
                      </dt>
                      <dd>{comparison.p50_cm} cm</dd>
                    </div>
                    <div>
                      <dt>{t('Preset reading', 'နမူနာ တိုင်းတာချက်')}</dt>
                      <dd>{comparison.reading_cm} cm</dd>
                    </div>
                    <div>
                      <dt>{t('Preset minus forecast', 'နမူနာ အနုတ် ခန့်မှန်းချက်')}</dt>
                      <dd>
                        {comparison.difference_cm > 0 ? '+' : ''}
                        {comparison.difference_cm} cm
                      </dd>
                    </div>
                  </dl>
                </>
              ) : (
                <p>{t('Matching follow-up unavailable', 'ကိုက်ညီသော နောက်ဆက်တွဲ မရှိပါ')}</p>
              )}
              <p>
                {t(
                  'Simulated readings cannot establish forecast accuracy or the effect of an action.',
                  'သရုပ်ပြသာ ဖြစ်သည်။ တိုင်းတာအတည်ပြု တိကျမှု၊ အကျိုးသက်ရောက်မှု သို့မဟုတ် စက်လုပ်ဆောင်မှု မဟုတ်ပါ။',
                )}
              </p>
            </section>
          ) : (
            view !== 'tests' && (
              <button className="wb-primary" onClick={() => send({ type: 'advance' })}>
                {t('Advance to next day', 'နောက်နေ့သို့ သွားပါ')}
              </button>
            )
          )}
        </>
      )}
      {view === 'tests' && !result && (
        <p>{fault ? inspect : t('No rehearsal result yet', 'ရလဒ် မရှိသေးပါ')}</p>
      )}
      {view !== 'tests' && (
        <div className="wb-tools">
          <button className="wb-button" onClick={onRegion}>
            {t('Regional records', 'ဒေသဆိုင်ရာ မှတ်တမ်းများ')}
          </button>
          <button
            className="wb-button"
            onClick={() => {
              if (window.confirm(t('Discard this replay?', 'သရုပ်ပြကို ဖျက်မလား။'))) {
                pending.current?.abort();
                send({ type: 'reset' });
              }
            }}
          >
            {t('Reset replay', 'အစမှပြန်စပါ')}
          </button>
        </div>
      )}
    </section>
  );
}
