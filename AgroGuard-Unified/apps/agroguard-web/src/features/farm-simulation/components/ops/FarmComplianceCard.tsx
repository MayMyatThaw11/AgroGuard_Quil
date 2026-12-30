import React, { useEffect, useState } from 'react';
import { getCertificates, getContract, type Certificate, type CertificateCalendar } from '../../lib/api.ts';
import { farmLoadProblem, type ContractParcel } from '../../lib/contractFarm.ts';
import { localeOf, useLang } from '../../lib/i18n.ts';
import { certificateLine, conversionLine, type ComplianceLine, type Conversion } from './complianceLines.ts';

type PlotRecord = ContractParcel & { conversion?: Conversion | null };
type Loaded<T> = { value: T; error: null } | { value: null; error: string };
type ComplianceState = {
  farmId: string;
  calendar: Loaded<CertificateCalendar>;
  plots: Loaded<PlotRecord[]>;
};

const PAGE = 500;

function settled<T>(farmId: string, result: PromiseSettledResult<T>): Loaded<T> {
  return result.status === 'fulfilled'
    ? { value: result.value, error: null }
    : { value: null, error: farmLoadProblem(farmId, result.reason) };
}

function Row({ title, line }: { title: string; line: ComplianceLine }) {
  return (
    <li>
      <span className={`ops-chip${line.tone === 'none' ? '' : ` is-${line.tone}`}`}>{line.word}</span>
      <span className="wrap-anywhere">
        <strong>{title}</strong> {line.text}
      </span>
    </li>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <p className="text-[11px] text-(--ops-red)" role="alert">
      {text}
    </p>
  );
}

export function FarmComplianceCard({ farmId }: { farmId: string }) {
  const lang = useLang();
  const my = lang === 'my';
  const [state, setState] = useState<ComplianceState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.allSettled([
      getCertificates(farmId, { limit: PAGE }, controller.signal),
      getContract(farmId, controller.signal).then((out) => (out.contract?.parcels ?? []) as PlotRecord[]),
    ]).then(([calendar, plots]) => {
      if (controller.signal.aborted) return;
      setState({ farmId, calendar: settled(farmId, calendar), plots: settled(farmId, plots) });
    });
    return () => controller.abort();
  }, [farmId]);

  const current = state?.farmId === farmId ? state : null;
  const formatDate = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString(localeOf(lang), {
      day: 'numeric',
      month: my ? 'numeric' : 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const certificates: Certificate[] = current?.calendar.value?.certificates ?? [];
  const total = current?.calendar.value?.total ?? 0;
  const loading = (
    <p className="text-[12px] text-(--ops-ink-2)" role="status">
      {my ? 'မှတ်တမ်းများ ဖတ်နေသည်' : 'Loading records'}
    </p>
  );

  return (
    <>
      <section className="ops-section">
        <h3 className="ops-eyebrow mb-2">{my ? 'လက်မှတ်နှင့် မှတ်ပုံတင်များ' : 'Certificates and registrations'}</h3>
        {!current && loading}
        {current?.calendar.error && <Problem text={current.calendar.error} />}
        {current?.calendar.value && certificates.length === 0 && (
          <p className="text-[12px] text-(--ops-ink-2)">
            {my
              ? 'လက်မှတ် မမှတ်ထားသေးပါ။ လယ်ယာမြေပုံရှိ မှတ်တမ်းများတွင် ထည့်ပါ။'
              : 'No certificate recorded yet. Add one under Records on the farm map.'}
          </p>
        )}
        {certificates.length > 0 && (
          <ul className="ops-options">
            {certificates.map((cert) => (
              <Row key={cert.id} title={cert.label} line={certificateLine(cert, my, formatDate)} />
            ))}
          </ul>
        )}
        {total > certificates.length && (
          <p className="mt-1 text-[11px] text-(--ops-amber)">
            {my ? `${total} ခုအနက် ${certificates.length} ခုသာ ပြထားသည်` : `Showing ${certificates.length} of ${total}`}
          </p>
        )}
      </section>
      <section className="ops-section">
        <h3 className="ops-eyebrow mb-2">{my ? 'အော်ဂဲနစ် ကူးပြောင်းမည့်ရက်' : 'Organic conversion by plot'}</h3>
        {!current && loading}
        {current?.plots.error && <Problem text={current.plots.error} />}
        {current?.plots.value?.length === 0 && (
          <p className="text-[12px] text-(--ops-ink-2)">
            {my ? 'ဤလယ်တွင် ကွက်မှတ်တမ်း မရှိသေးပါ' : 'No plots recorded for this farm yet'}
          </p>
        )}
        {current?.plots.value && current.plots.value.length > 0 && (
          <ul className="ops-options">
            {current.plots.value.map((plot) => (
              <Row key={plot.id} title={plot.id} line={conversionLine(plot.conversion, my, formatDate)} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
