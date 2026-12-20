import { useEffect, useState } from 'react';
import { getLots } from '../lib/api';
import { ApiError } from '../lib/apiError';
import { completeLots, lotSummary } from '../lib/farmmap/harvestWatch';
import { useLang } from '../lib/i18n';

async function load(farmId: string, signal: AbortSignal) {
  const list = await completeLots(farmId, (offset) =>
    getLots(farmId, { offset, limit: 100 }, signal),
  );
  const now = Date.now();
  const summary = lotSummary(list, farmId, now);
  const readings = lotSummary(
    { ...list, lots: list.lots.map((lot) => ({ ...lot, flags: [] })) },
    farmId,
    now,
  );
  if (!summary || !readings) throw Error('Invalid lot coverage');
  return {
    measured: readings.checked,
    missing: readings.unknown,
    flagged: summary.flags,
    eligible: readings.checked + readings.unknown,
    excluded: list.total - readings.checked - readings.unknown,
    issues: summary.issues,
    now,
  };
}

type Retrieval = { farmId: string; attempt: number } & (
  { state: 'ready'; value: Awaited<ReturnType<typeof load>> } | { state: 'denied' | 'failed' }
);

export function LotEvidence({ farmId }: { farmId: string }) {
  const my = useLang() === 'my';
  const t = (en: string, mm: string) => (my ? mm : en);
  const [attempt, refresh] = useState(0);
  const [result, setResult] = useState<Retrieval>();
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    load(farmId, signal)
      .then((value) => {
        if (!controller.signal.aborted) setResult({ farmId, attempt, state: 'ready', value });
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setResult({
            farmId,
            attempt,
            state: e instanceof ApiError && [401, 403].includes(e.status) ? 'denied' : 'failed',
          });
      });
    return () => controller.abort();
  }, [farmId, attempt]);
  const current = result?.farmId === farmId && result.attempt === attempt ? result : null;
  const data = current?.state === 'ready' ? current.value : null;
  return (
    <section className="aq-regional" aria-live="polite">
      <h3>
        {t('Post-harvest lots · past 30 days', 'ရိတ်သိမ်းပြီး သီးနှံအသုတ်များ · နောက်ဆုံး ရက် ၃၀')}{' '}
        · {farmId}
      </h3>
      {!current && <p>{t('Checking all pages…', 'မှတ်တမ်းအားလုံး စစ်ဆေးနေသည်…')}</p>}
      {current?.state === 'denied' && (
        <p>
          {t('Farm access denied. Check your selection.', 'စိုက်ခင်းမှတ်တမ်း ကြည့်ခွင့်မရှိပါ။')}
        </p>
      )}
      {current?.state === 'failed' && (
        <p>
          {t('Incomplete coverage. Counts withheld.', 'မှတ်တမ်းမပြည့်စုံ၍ အရေအတွက် မပြနိုင်ပါ။')}
        </p>
      )}
      {data && (
        <>
          <p>
            {new Date(data.now).toLocaleString(my ? 'my-MM' : 'en-GB', { timeZone: 'Asia/Yangon' })}{' '}
            MMT
          </p>
          <p>
            {t('Eligible', 'အကျုံးဝင်')} {data.eligible} ·{' '}
            {t('Excluded (voided or outside window)', 'ပယ်ဖျက် သို့မဟုတ် ကာလပြင်ပ')} {data.excluded}
          </p>
          <p>
            {t('Moisture or broken grain recorded', 'အစိုဓာတ် သို့မဟုတ် အကျိုးအကြေ မှတ်တမ်းရှိ')}{' '}
            {data.measured} · {t('Missing', 'မရှိ')} {data.missing}
          </p>
          <p>
            {t('Flagged across both groups', 'အုပ်စုနှစ်ခုမှ သတိပေးချက်ရှိသော အသုတ်')}{' '}
            {data.flagged}
          </p>
          {data.flagged > 0 && (
            <details>
              <summary>{t('Review flags', 'သတိပေးချက် ကြည့်ရန်')}</summary>
              <ul>
                {data.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {current && (
        <button className="wb-button" onClick={() => refresh((n) => n + 1)}>
          {data ? t('Refresh lots', 'ပြန်ဖတ်ရန်') : t('Retry', 'ပြန်ကြိုးစားရန်')}
        </button>
      )}
    </section>
  );
}
