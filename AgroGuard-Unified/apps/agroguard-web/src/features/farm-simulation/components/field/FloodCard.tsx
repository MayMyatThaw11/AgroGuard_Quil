import React, { useEffect, useState } from 'react';
import { getRisk, type FarmRisk } from '../../lib/api.ts';
import { floodNotice } from '../../lib/floodNotice.ts';
import { useLang } from '../../lib/i18n.ts';

type Loaded = { farmId: string; risk: FarmRisk | 'error' };

export function useFlood(farmId: string, online: boolean): FarmRisk | 'error' | null {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    getRisk(farmId, AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]))
      .then((risk) => setLoaded({ farmId, risk }))
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ farmId, risk: 'error' });
      });
    return () => controller.abort();
  }, [farmId, online]);
  return loaded?.farmId === farmId ? loaded.risk : null;
}

export const isFloodWarning = (risk: FarmRisk | 'error' | null) => risk !== null && risk !== 'error' && (risk.level === 'watch' || risk.level === 'high');

export const FloodCard: React.FC<{ risk: FarmRisk | 'error' }> = ({ risk }) => {
  const my = useLang() === 'my';
  const notice = floodNotice(risk, my);
  return (
    <section className={`ops-task field-flood is-${notice.tone} mb-4`} aria-labelledby="flood-title">
      <h2 id="flood-title" className="field-step-title">{notice.title}</h2>
      <p className="mt-1">{notice.body}</p>
      {notice.older && <p className="mt-1">{my ? 'ယခင် ခန့်မှန်းချက်ကို ပြထားသည်။ အသစ် မရသေးပါ။' : 'This is an earlier forecast. A new one could not be loaded.'}</p>}
    </section>
  );
};
