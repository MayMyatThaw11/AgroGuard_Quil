import React, { useEffect, useState } from 'react';
import { request } from '../../lib/api.ts';
import { useT } from '../../lib/i18n.ts';

type Result = {
  model: string;
  predicts: string;
  baseline: string | null;
  metric: string | null;
  value: number | null;
  baseline_value: number | null;
  pairs: number | null;
  status: string;
  reason: string | null;
  source: string;
};
type Card = { farm_id: string; generated_at: string; rows: Result[]; note: string };

export function ModelResults({ farmId }: { farmId: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<Card | null>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setCard(undefined);
    request<Card>('/api/v1/agriquill/contracts/' + encodeURIComponent(farmId) + '/model-card',
      { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) })
      .then(data => {
        if (!controller.signal.aborted) setCard(data.farm_id === farmId && Array.isArray(data.rows) ? data : null);
      })
      .catch(() => { if (!controller.signal.aborted) setCard(null); });
    return () => controller.abort();
  }, [farmId, open, attempt]);

  return <details className="fv-models" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{t('fieldLab.models')} · {farmId}</summary>
    {open && (card === null ? <button type="button" onClick={() => retry(n => n + 1)}>
      {t('farmMap.common.unavailable')} · {t('farmMap.common.retry')}
    </button> : card?.farm_id === farmId ? <>
      <small>{card.generated_at} · {card.note}</small>
      {card.rows.map((row, i) => <details key={i}>
        <summary>{row.model} · <strong>{row.status}</strong></summary>
        <p>{row.predicts}</p>
        {row.reason && <p>{row.reason}</p>}
        <p className="tabular-nums">{row.metric} · {row.value ?? '—'} · n = {row.pairs ?? '—'}</p>
        {row.baseline && <p className="tabular-nums">{row.baseline} · {row.baseline_value ?? '—'}</p>}
        <small>{row.source}</small>
      </details>)}
    </> : t('farmMap.common.loading'))}
  </details>;
}
