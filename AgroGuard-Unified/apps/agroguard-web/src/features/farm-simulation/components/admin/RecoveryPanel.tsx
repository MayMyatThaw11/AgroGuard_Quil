import { getRecovery, retryJob } from '../../lib/api.ts';
import { useLang } from '../../lib/i18n.ts';
import { LoadState } from './AdminParts.tsx';
import { useAction, useLoaded } from './adminHooks.ts';
import { countText, reasonText, timeText } from './adminText.ts';

function SectionProblem({ state }: { state: 'ok' | 'off' | 'unavailable' }) {
  const my = useLang() === 'my';
  return state === 'unavailable' ? (
    <p role="alert">{my ? 'ဤအပိုင်းကို ဖတ်မရပါ။ အခြားအပိုင်းများ အလုပ်လုပ်နေသည်။' : 'This part cannot be read. The other parts still work.'}</p>
  ) : null;
}

export function RecoveryPanel() {
  const my = useLang() === 'my';
  const state = useLoaded(getRecovery);
  const { busy, message, run } = useAction(my);
  const view = state.data;
  const down = view?.services.filter((row) => row.state !== 'closed') ?? [];
  const none = <p>{my ? 'ပြဿနာ မတွေ့ပါ' : 'No problem found'}</p>;
  return (
    <section>
      <LoadState title={my ? 'ဝန်ဆောင်မှု ပြန်လည်ထူထောင်ရေး' : 'Service recovery'} state={state} />
      {message ? <p role="status">{message}</p> : null}
      {view ? (
        <>
          <p className="is-quiet">
            {my ? 'စစ်ဆေးချိန်' : 'Checked'} {timeText(view.checked_at, my)}
          </p>
          <h3>{my ? 'ဈေးကွက်' : 'Market'}</h3>
          <p>
            {view.market.state === 'ok'
              ? my
                ? 'ရနိုင်သည်'
                : 'Available'
              : view.market.state === 'off'
                ? my
                  ? 'ဈေးကွက် ပိတ်ထားသည်။ ဝယ်ရောင်း၍ မရပါ။'
                  : 'The market is switched off. Buying and selling are not available.'
                : my
                  ? 'မရနိုင်ပါ။ ဝယ်ရောင်း၍ မရပါ။'
                  : 'Not available. Buying and selling are affected.'}
          </p>
          <h3>{my ? 'ပြင်ပ အချက်အလက်' : 'Outside data'}</h3>
          {down.length ? (
            <ul className="aq-admin-list">
              {down.map((row) => (
                <li key={row.name}>
                  {my ? 'ရပ်နားထားသည်' : 'Paused after repeated failures'}: {row.affects}
                </li>
              ))}
            </ul>
          ) : (
            none
          )}
          <h3>{my ? 'တိုင်းတာချက် ဟောင်းနေသော လယ်ယာများ' : 'Farms with old or no water readings'}</h3>
          <SectionProblem state={view.feeds.state} />
          {view.feeds.rows.length ? (
            <>
              <ul className="aq-admin-list">
                {view.feeds.rows.map((row) => (
                  <li key={row.farm_id + row.device}>
                    <strong>{row.farm_id}</strong> · {row.device} · {reasonText(row.state, my)}
                    {row.last_seen ? ` · ${timeText(row.last_seen, my)}` : ''}
                  </li>
                ))}
              </ul>
              <p className="is-quiet">
                {my ? 'ဖုန်းတွင် မပို့ရသေးသော မှတ်တမ်း ရှိနိုင်သည်။' : 'A quiet farm may still have unsent records on a phone.'}
              </p>
            </>
          ) : view.feeds.state === 'ok' ? (
            none
          ) : null}
          <h3>{my ? 'ပျောက်နေသော အာရုံခံ တိုင်းတာချက်များ' : 'Missing sensor reports'}</h3>
          <SectionProblem state={view.gaps.state} />
          {view.gaps.rows.length ? (
            <>
              <ul className="aq-admin-list">
                {view.gaps.rows.map((row) => (
                  <li key={row.farm_id + row.device}>
                    <strong>{row.farm_id}</strong> · {row.device} ·{' '}
                    {my
                      ? `${countText(row.expected)} ကြိမ်တွင် ${countText(row.missing)} ကြိမ် ပျောက်နေသည်`
                      : `${countText(row.missing)} of ${countText(row.expected)} missing`}
                    <p className="is-quiet">
                      {my ? 'အကြာဆုံး ပျောက်ချိန်' : 'Longest gap'}: {timeText(row.longest.from, my)} – {timeText(row.longest.to, my)}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="is-quiet">
                {my
                  ? `လွန်ခဲ့သော ၃ ရက်အတွင်း၊ ${view.gaps.every_min} မိနစ်လျှင် တစ်ကြိမ် ပို့ရမည်ဟု ယူဆထားသည်။`
                  : `Last 3 days, assuming one report every ${view.gaps.every_min} minutes.`}
              </p>
            </>
          ) : view.gaps.state === 'ok' ? (
            none
          ) : null}
          <h3>{my ? 'လက်မခံခဲ့သော မှတ်တမ်းများ' : 'Records not accepted'}</h3>
          <SectionProblem state={view.rejected.state} />
          {view.rejected.rows.length ? (
            <ul className="aq-admin-list">
              {view.rejected.rows.map((row) => (
                <li key={row.reference}>
                  <strong>{row.farm_id ?? (my ? 'လယ်ယာ မသိ' : 'Farm not known')}</strong> · {row.fields.map((f) => f.replaceAll('_', ' ')).join(', ')} · {timeText(row.at, my)}
                  <p className="is-quiet">
                    {row.partly_saved ? (my ? 'ကျန်အချက်များ သိမ်းပြီး' : 'The other values were saved') : my ? 'ဘာမှ မသိမ်းရသေးပါ' : 'Nothing was saved'} ·{' '}
                    {my ? 'ကိုးကားအမှတ်' : 'reference'} {row.reference}
                  </p>
                </li>
              ))}
            </ul>
          ) : view.rejected.state === 'ok' ? (
            none
          ) : null}
          {view.rejected.refused_since_start ? (
            <p>
              {my
                ? `ဆာဗာ စဖွင့်ပြီးနောက် ပယ်ချခံရသော ပို့မှု ${view.rejected.refused_since_start} ကြိမ်။ မည်သည့်လယ်ယာ ဖြစ်သည်ကို မမှတ်တမ်းတင်ထားပါ။`
                : `${view.rejected.refused_since_start} uploads refused since the server started. Their farms were not recorded.`}
            </p>
          ) : null}
          <h3>{my ? 'နောက်ခံ အလုပ်များ' : 'Background jobs'}</h3>
          <SectionProblem state={view.jobs.state} />
          {view.jobs.rows.length ? (
            <ul className="aq-admin-list">
              {view.jobs.rows.map((row) => (
                <li key={row.run_id} className="aq-admin-row">
                  <span>
                    <strong>{row.job.replaceAll('_', ' ')}</strong> · {reasonText(row.status, my)}
                    {row.error ? ` · ${row.error}` : ''}
                  </span>
                  <button
                    type="button"
                    className="wb-button"
                    disabled={busy}
                    onClick={() => void run(() => retryJob(row.run_id), my ? 'ထပ်မံ စတင်ပြီ' : 'Started again', state.reload)}
                  >
                    {my ? 'တစ်ကြိမ် ထပ်စမ်းရန်' : 'Try once more'}
                  </button>
                </li>
              ))}
            </ul>
          ) : view.jobs.state === 'ok' ? (
            none
          ) : null}
        </>
      ) : null}
    </section>
  );
}
