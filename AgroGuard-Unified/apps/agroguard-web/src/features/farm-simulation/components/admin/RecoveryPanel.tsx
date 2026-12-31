import type { ReactNode } from 'react';
import { getRecovery, retryJob, type RecoveryView } from '../../lib/api.ts';
import { useLang } from '../../lib/i18n.ts';
import { LoadState } from './AdminParts.tsx';
import { useAction, useLoaded } from './adminHooks.ts';
import { countText, minutesText, reasonText, timeText } from './adminText.ts';

function Part({ title, next, children }: { title: string; next?: string; children: ReactNode }) {
  const my = useLang() === 'my';
  return (
    <section>
      <h3>{title}</h3>
      {children}
      {next ? (
        <p>
          <strong>{my ? 'ဆက်လုပ်ရန်' : 'What to do'}:</strong> {next}
        </p>
      ) : null}
    </section>
  );
}

function Uploads({ uploads }: { uploads: RecoveryView['uploads'] }) {
  const my = useLang() === 'my';
  return (
    <>
      <ul className="aq-admin-list">
        {uploads.rows.map((row) => (
          <li key={row.path}>
            <strong>{reasonText(row.path, my)}</strong> · {reasonText(row.state, my)}
          </li>
        ))}
      </ul>
      {uploads.outages.length ? (
        <>
          <h4>{my ? 'လွန်ခဲ့သော ၇ ရက်အတွင်း ရပ်နားခဲ့ချိန်များ' : 'Interruptions in the last 7 days'}</h4>
          <ul className="aq-admin-list">
            {uploads.outages.map((row) => (
              <li key={row.path + row.started}>
                <strong>{reasonText(row.path, my)}</strong> · {reasonText(row.cause, my)}
                <p>
                  {timeText(row.started, my)} – {row.ended ? timeText(row.ended, my) : my ? 'မပြီးသေးပါ' : 'still going on'}
                </p>
                <p className="is-quiet">
                  {row.verified
                    ? my
                      ? 'အတည်ပြုပြီး။ ဤအချိန်ကို ဖုန်းများ၏ စောင့်ချိန်တွင် မတွက်ပါ။'
                      : 'Confirmed. This time is not counted against the phones.'
                    : my
                      ? 'တစ်ကြိမ်သာ တွေ့သည်၊ အတည်မပြုရသေးပါ။ စောင့်ချိန်တွင် တွက်ဆဲဖြစ်သည်။'
                      : 'Seen only once, not confirmed. The time still counts as waiting.'}{' '}
                  {row.repair_late
                    ? my
                      ? '၁ နာရီအတွင်း ပြင်ရန် ရည်မှန်းချက် မမီပါ။'
                      : 'The 1 hour repair target was missed.'
                    : row.ended
                      ? null
                      : `${my ? 'ပြင်ပြီးရမည့် အချိန်' : 'Repair due by'} ${timeText(row.repair_due, my)}`}
                </p>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {uploads.photos_waiting.length ? (
        <>
          <h4>{my ? 'မရောက်သေးသော ဓာတ်ပုံများ' : 'Photos not received yet'}</h4>
          <ul className="aq-admin-list">
            {uploads.photos_waiting.map((row) => (
              <li key={row.reference}>
                <strong>{row.farm_id ?? (my ? 'လယ်ယာ မသိ' : 'Farm not known')}</strong> · {row.device}
                {row.late ? (my ? ' · နောက်ကျနေသည်' : ' · late') : ''}
                <p className="is-quiet">
                  {my ? 'တိုင်းတာချက် သိမ်းချိန်' : 'Reading saved'} {timeText(row.since, my)} · {my ? 'ဓာတ်ပုံ ရောက်ရမည့်အချိန်' : 'photo due'}{' '}
                  {timeText(row.adjusted_deadline, my)}
                  {row.adjusted_deadline === row.deadline ? '' : ` (${my ? 'မူလ' : 'first due'} ${timeText(row.deadline, my)})`}
                </p>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

function Releases({ releases }: { releases: RecoveryView['releases'] }) {
  const my = useLang() === 'my';
  return (
    <>
      <p>
        {my ? 'လက်ရှိ ဗားရှင်း' : 'Current version'}: <strong>{releases.current ?? (my ? 'မရှိပါ' : 'none')}</strong>
        {releases.paused ? (my ? ' · ထုတ်ပြန်မှု အသစ်များ ရပ်ထားသည်' : ' · new releases are stopped') : ''}
      </p>
      <details>
        <summary>
          {my ? 'မှတ်တမ်း' : 'History'} · {releases.rows.length}
        </summary>
        <ul className="aq-admin-list">
          {releases.rows.map((row, index) => (
            <li key={`${row.at}-${index}`}>
              <strong>{reasonText(row.event, my)}</strong> · {row.release}
              {row.left ? ` (${my ? 'မှ' : 'from'} ${row.left})` : ''} · {timeText(row.at, my)} · {row.actor.replace(/^code:/, '')}
              {row.changed?.length ? (
                <p>
                  {my ? 'ပြောင်းလဲသည်' : 'Changed'}: {row.changed.map((part) => reasonText(part, my)).join(', ')} · {my ? 'ရရှိသူများ' : 'received by'}{' '}
                  {row.test_group ?? (my ? 'မသိရပါ' : 'not known')}
                </p>
              ) : null}
              {row.reason || row.problems ? <p>{row.reason ?? row.problems?.join('; ')}</p> : null}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

export function RecoveryPanel() {
  const my = useLang() === 'my';
  const state = useLoaded(getRecovery);
  const { busy, message, run } = useAction(my);
  const view = state.data;
  const fine: string[] = [];

  function part(title: string, read: 'ok' | 'off' | 'unavailable', found: boolean, body: ReactNode, next?: string) {
    if (read === 'unavailable')
      return (
        <Part title={title} next={my ? 'ပြန်ဖွင့်ပါ။ ထပ်ဖြစ်လျှင် ဆာဗာ တာဝန်ခံကို အကြောင်းကြားပါ။' : 'Press Refresh. If it happens again, tell the person who runs the server.'}>
          <p role="alert">{my ? 'ဤအပိုင်းကို ဖတ်မရပါ။ အခြားအပိုင်းများ အလုပ်လုပ်နေသည်။' : 'This part cannot be read. The other parts still work.'}</p>
        </Part>
      );
    if (!found) {
      fine.push(title);
      return null;
    }
    return (
      <Part title={title} next={next}>
        {body}
      </Part>
    );
  }

  const down = view?.services.filter((row) => row.state !== 'closed') ?? [];
  const stopped = view?.uploads.rows.some((row) => row.state !== 'working') ?? false;
  const parts = view ? (
    <>
      {part(
        my ? 'ဖုန်းမှ ပို့မှုများ' : 'Phone uploads',
        view.uploads.state,
        stopped || view.uploads.outages.length > 0 || view.uploads.photos_waiting.length > 0,
        <Uploads uploads={view.uploads} />,
        stopped
          ? my
            ? 'ဆာဗာ တာဝန်ခံကို ချက်ချင်း အကြောင်းကြားပါ။ ပို့မရသော မှတ်တမ်းများကို ဖုန်းတွင် သိမ်းထားသည်။'
            : 'Tell the person who runs the server now. Records that cannot be sent stay on the phones.'
          : view.uploads.photos_waiting.length
            ? my
              ? 'လယ်သမားကို လိုင်းရသည့်နေရာတွင် အက်ပ်ဖွင့်ခိုင်းပါ။ ဓာတ်ပုံ ဖုန်းထဲတွင် ရှိသေးသည်။'
              : 'Ask the farmer to open the app where there is signal. The photo should still be on the phone.'
            : undefined
      )}
      {part(
        my ? 'ဈေးကွက်' : 'Market',
        view.market.state,
        view.market.state === 'off',
        <p>{my ? 'ဈေးကွက် ပိတ်ထားသည်။ လယ်သမားနှင့် ဝယ်သူများ ဝယ်ရောင်း၍ မရပါ။' : 'The market is switched off. Farmers and buyers cannot buy or sell.'}</p>,
        my ? 'ဤသည်မှာ ဆက်တင်ဖြစ်ပြီး ချို့ယွင်းမှု မဟုတ်ပါ။ ဖွင့်သင့်လျှင် စီမံကိန်း တာဝန်ခံကို မေးပါ။' : 'This is a setting, not a fault. Ask the project owner if it should be on.'
      )}
      {part(
        my ? 'ပြင်ပ အချက်အလက်' : 'Outside data',
        'ok',
        down.length > 0,
        <ul className="aq-admin-list">
          {down.map((row) => (
            <li key={row.name}>
              {my ? 'ခဏ ရပ်နားထားသည်' : 'Paused after repeated failures'}: {row.affects}
            </li>
          ))}
        </ul>,
        my ? 'စောင့်ပါ။ စနစ်က အလိုအလျောက် ထပ်စမ်းမည်။' : 'Wait. The system tries again by itself.'
      )}
      {part(
        my ? 'တိုင်းတာချက် ဟောင်းနေသော လယ်ယာများ' : 'Farms with old or no water readings',
        view.feeds.state,
        view.feeds.rows.length > 0,
        <ul className="aq-admin-list">
          {view.feeds.rows.map((row) => (
            <li key={row.farm_id + row.device}>
              <strong>{row.farm_id}</strong> · {row.device} · {reasonText(row.state, my)}
              {row.last_seen ? ` · ${timeText(row.last_seen, my)}` : ''}
            </li>
          ))}
        </ul>,
        my
          ? '“လယ်ကွင်း အမှုများ” တွင် သတိပေးချက် ရှိမရှိ ကြည့်ပါ။ ဖုန်းတွင် မပို့ရသေးသော မှတ်တမ်း ရှိနိုင်သည်။'
          : 'Look for an alert under Field cases. A quiet farm may still have unsent records on a phone.'
      )}
      {part(
        my ? 'ပျောက်နေသော အာရုံခံ တိုင်းတာချက်များ' : 'Missing sensor reports',
        view.gaps.state,
        view.gaps.rows.length > 0,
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
        </>,
        my ? 'အာရုံခံကိရိယာ၏ ဘက်ထရီနှင့် ဂိတ်ဝေး လိုင်းကို စစ်ပါ။' : 'Check the sensor battery and the gateway signal.'
      )}
      {part(
        my ? 'လက်မခံခဲ့သော မှတ်တမ်းများ' : 'Records not accepted',
        view.rejected.state,
        view.rejected.rows.length > 0 || Boolean(view.rejected.refused_since_start),
        <>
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
          {view.rejected.refused_since_start ? (
            <p>
              {my
                ? `ဆာဗာ စဖွင့်ပြီးနောက် ပယ်ချခံရသော ပို့မှု ${view.rejected.refused_since_start} ကြိမ်။ မည်သည့်လယ်ယာ ဖြစ်သည်ကို မမှတ်တမ်းတင်ထားပါ။`
                : `${view.rejected.refused_since_start} uploads refused since the server started. Their farms were not recorded.`}
            </p>
          ) : null}
        </>,
        view.rejected.rows.length
          ? my
            ? 'လယ်ယာကို ထိုတန်ဖိုး ပြန်တိုင်းပြီး ပြန်ပို့ခိုင်းပါ။ IT က တန်ဖိုးကို မပြင်နိုင်ပါ။'
            : 'Ask the farm to measure that value again and send it. IT cannot change the value.'
          : undefined
      )}
      {part(
        my ? 'နောက်ခံ အလုပ်များ' : 'Background jobs',
        view.jobs.state,
        view.jobs.rows.length > 0,
        <ul className="aq-admin-list">
          {view.jobs.rows.map((row) => (
            <li key={row.run_id} className="aq-admin-row">
              <span>
                <strong>{row.job.replaceAll('_', ' ')}</strong> · {reasonText(row.status, my)} · {minutesText(row.waiting_s, my)}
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
        </ul>,
        my ? 'တစ်ကြိမ် ထပ်စမ်းပါ။ ထပ်ရပ်လျှင် အလုပ်အမည်ကို ဆာဗာ တာဝန်ခံထံ ပို့ပါ။' : 'Try once more. If it stops again, send the job name to the person who runs the server.'
      )}
      {part(
        my ? 'အက်ပ် ထုတ်ပြန်မှုများ' : 'App releases',
        view.releases.state,
        view.releases.state === 'ok',
        <Releases releases={view.releases} />,
        view.releases.paused
          ? my
            ? 'ပြဿနာ မဖြေရှင်းမီ အသစ် မထုတ်ပါနှင့်။ ဖုန်းရှိ မပို့ရသေးသော မှတ်တမ်းများ မပျောက်ပါ။'
            : 'Do not release again until the problem is fixed. Unsent records on phones are kept.'
          : undefined
      )}
    </>
  ) : null;

  return (
    <section>
      <LoadState title={my ? 'ဝန်ဆောင်မှု ပြန်လည်ထူထောင်ရေး' : 'Service recovery'} state={state} />
      {message ? <p role="status">{message}</p> : null}
      {view ? (
        <>
          <p className="is-quiet">
            {my ? 'စစ်ဆေးချိန်' : 'Checked'} {timeText(view.checked_at, my)}
          </p>
          {parts}
          {fine.length ? (
            <>
              <h3>{my ? 'ပြဿနာ မတွေ့သော အပိုင်းများ' : 'No problem found'}</h3>
              <p>{fine.join(' · ')}</p>
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
