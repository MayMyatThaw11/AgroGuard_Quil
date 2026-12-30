import { useEffect, useState } from 'react';
import { getMonitoring, request, type MonitoringPaddy } from '../lib/api';
import { useLang } from '../lib/i18n';
import type { FarmTarget } from '../lib/farmview/farmTarget';
import { readingState } from './readingState';

type Reading = {
  device_id: string;
  metric: string;
  value: number;
  source: string;
  observed_at: string;
};
type Evidence = { paddy: MonitoringPaddy; reading: Reading | null; checked: number };

async function inspect(target: FarmTarget, device: string, signal: AbortSignal): Promise<Evidence> {
  const query = new URLSearchParams({ device_id: device, metric: 'water_depth_cm' });
  const [report, latest] = await Promise.all([
    getMonitoring(target.id, signal),
    request<{ reading: Reading | null }>('/api/v1/agriquill/telemetry/latest?' + query, { signal }),
  ]);
  const rows = report.paddies?.filter((row) => row.id === target.selectedId);
  if (
    report.farm_id !== target.id ||
    report.status !== 'OK' ||
    rows?.length !== 1 ||
    rows[0].sensor?.device_id !== device
  )
    throw Error('Field unavailable');
  const reading = latest.reading;
  const checked = Date.now();
  if (
    reading &&
    (reading.device_id !== device ||
      reading.metric !== 'water_depth_cm' ||
      !reading.source ||
      !Number.isFinite(reading.value) ||
      !(Date.parse(reading.observed_at) <= checked))
  )
    throw Error('Unverified reading');
  return { paddy: rows[0], reading, checked };
}

export function FieldMonitoring({ target }: { target: FarmTarget }) {
  const my = useLang() === 'my';
  const t = (en: string, mm: string) => (my ? mm : en);
  const device =
    target.fields.find((f) => f.id === target.selectedId)?.sensors?.water_depth ??
    target.farmSensors?.water_depth;
  const [attempt, retry] = useState(0);
  const [data, set] = useState<Evidence | null>();
  useEffect(() => {
    if (!device || target.kind !== 'own') return;
    const controller = new AbortController();
    set(undefined);
    inspect(target, device, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
      .then((result) => {
        if (!controller.signal.aborted) set(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) set(null);
      });
    return () => controller.abort();
  }, [device, target, attempt]);
  const date = (v: number | string) =>
    new Date(v).toLocaleString(my ? 'my-MM' : 'en-GB', { timeZone: 'Asia/Yangon' }) + ' MMT';
  const row = data?.paddy,
    reading = data?.reading;
  const state = readingState(Boolean(reading), row?.sensor);
  const warning = {
    current: null,
    missing: t(
      'Water depth is not known. Measure the tube before deciding.',
      'ရေအနက် မသိရပါ။ ဆုံးဖြတ်မီ ရေပြွန်ကို တိုင်းပါ။',
    ),
    stale: t(
      'This reading is too old for today’s water decision. Measure again.',
      'ဤတိုင်းတာချက်သည် ဟောင်းနေပြီ။ ယနေ့ ရေဆုံးဖြတ်ရန် ပြန်တိုင်းပါ။',
    ),
    check: t(
      'Check the device before using this reading.',
      'ဤတိုင်းတာချက်ကို မသုံးမီ ကိရိယာကို စစ်ပါ။',
    ),
  }[state];
  return (
    <section className="aq-monitor">
      <h2>{t('Field evidence · read only', 'လယ်ကွက် အချက်အလက် · ဖတ်ရန်သာ')}</h2>
      {!device ? (
        <p>{t('No water depth device declared.', 'ရေအနက် တိုင်းကိရိယာ မသတ်မှတ်ထားပါ။')}</p>
      ) : (
        <>
          <strong>{device}</strong>
          {data === undefined ? (
            <p role="status">{t('Checking readings…', 'စစ်ဆေးနေသည်')}</p>
          ) : (
            <>
              {!data ? (
                <p>
                  {t(
                    'Unable to verify this device and field.',
                    'ကိရိယာနှင့် လယ်ကွက် အတည်မပြုနိုင်ပါ။',
                  )}
                </p>
              ) : (
                <>
                  <p className="tabular-nums">
                    {t('Checked', 'စစ်ဆေးချိန်')} · {date(data.checked)} · {row?.sensor?.status}
                  </p>
                  <p className="tabular-nums">
                    {reading ? (
                      <>
                        {reading.source} · {reading.value} cm (0 cm ={' '}
                        {t('soil surface', 'မြေမျက်နှာပြင်')}) · {date(reading.observed_at)} ·{' '}
                        {Math.floor((data.checked - Date.parse(reading.observed_at)) / 60000)} min
                      </>
                    ) : (
                      t('No reading', 'တိုင်းတာချက်မရှိပါ')
                    )}
                  </p>
                  {warning && <p role="status">{warning}</p>}
                  {row?.sensor?.issues.map((issue) => (
                    <p key={issue}>
                      {t('Inspect device', 'ကိရိယာစစ်ပါ')} · {issue}
                    </p>
                  ))}
                  {row?.scout && (
                    <p className="tabular-nums">
                      {t('Manual scout record', 'ကိုယ်တိုင်မှတ်တမ်း')} · {row.scout.value_cm} cm ·{' '}
                      {date(row.scout.observed_at)}
                    </p>
                  )}
                  <p className="tabular-nums">
                    {t('Model estimate', 'မော်ဒယ်ခန့်မှန်းချက်')} ·{' '}
                    {row?.model ? row.model.depth_cm + ' cm' : '—'}
                  </p>
                  {row?.missing.map(({ field, reason }) => (
                    <p key={field + reason}>{reason}</p>
                  ))}
                </>
              )}
              <button className="wb-button" onClick={() => retry((v) => v + 1)}>
                {t('Refresh evidence', 'ပြန်စစ်ရန်')}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
