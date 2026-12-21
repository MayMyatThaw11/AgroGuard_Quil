import React, { useEffect, useState } from 'react';
import { CloudRain, LocateFixed, TriangleAlert } from 'lucide-react';
import { getLots } from '../../lib/api.ts';
import { ApiError } from '../../lib/apiError.ts';
import { useT } from '../../lib/i18n.ts';
import type { FarmMapEngine } from '../../lib/farmmap/engine/engineTypes.ts';
import { completeLots, lotSummary, rainForecast, rainWindow, regionAt } from '../../lib/farmmap/harvestWatch.ts';
import regions from '../../lib/farmmap/mm-admin1.json';
import type { OwnFarmLive } from './useOwnFarms.ts';
import { HarvestOverlay } from './HarvestOverlay.tsx';
import { ExposurePanel } from './ExposurePanel.tsx';

type Props = {
  farms: readonly OwnFarmLive[];
  engine: FarmMapEngine | null;
  loaded: boolean;
  error: boolean;
  incomplete: boolean;
  reload: () => void;
};

type Farm = { id: string; area: string; revision: string };
type Result = NonNullable<ReturnType<typeof lotSummary>> | 'denied' | 'failed';
type Rain = { mm: (number | null)[]; at: number };

function loadFarmLots(id: string, signal: AbortSignal) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
  return completeLots(id, offset => getLots(id, { offset, limit: 100 }, deadline));
}

export default function HarvestWatch({ farms, ...props }: Props) {
  const [history, setHistory] = useState(false);
  const t = useT();
  const eligible: Farm[] = [];
  let missing = props.incomplete;
  for (const f of farms) {
    if (f.seed !== false || f.spec.farm.country !== 'MM') continue;
    const pos = f.spec.farm.location;
    const area = pos && pos.every(Number.isFinite) && regionAt(regions, pos[0], pos[1]);
    if (area) eligible.push({id:f.id, area, revision:f.sha256});
    else missing = true;
  }
  eligible.sort((a,b) => a.id.localeCompare(b.id));
  return <section className="aq-watch">
    <div className="aq-watch-mode">
      <button type="button" aria-pressed={!history} onClick={() => setHistory(false)}>{t('watch.title')}</button>
      <button type="button" aria-pressed={history} onClick={() => setHistory(true)}>{t('watch.flood')}</button>
    </div>
    {history ? <ExposurePanel engine={props.engine} /> :
      <Report key={JSON.stringify([props.loaded, props.error, eligible])}
        {...props} incomplete={missing} farms={props.error ? [] : eligible} />}
  </section>;
}

function Report({ farms, engine, error, loaded, incomplete, reload }: Omit<Props, 'farms'> & { farms: Farm[] }) {
  const t = useT();
  const [scope] = useState(farms);
  const [tick, refresh] = useState(0);
  const [results, setResults] = useState<Map<string, Result> | null>(null);
  const [at, setAt] = useState<number>();
  const [rain, setRain] = useState<Rain>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setAt(undefined);
    setRain(undefined);
    setResults(null);
    const now = Date.now();
    const queue = scope.slice();
    const next = new Map<string, Result>();
    const worker = async () => {
      while (queue.length && !signal.aborted) {
        const { id } = queue.shift()!;
        try {
          const summary = lotSummary(await loadFarmLots(id, signal), id, now);
          next.set(id, summary ?? 'failed');
        } catch (err) {
          next.set(id, err instanceof ApiError && [401,403].includes(err.status) ? 'denied' : 'failed');
        }
      }
    };
    void Promise.all(Array.from({length:Math.min(queue.length,4)},worker)).then(() => {
      if (signal.aborted) return;
      setResults(next);
      if ([...next.values()].some(v => typeof v === 'object')) setAt(Date.now());
    });
    void rainForecast(regions, AbortSignal.any([signal, AbortSignal.timeout(12000)]))
      .then(grids => {
        if (!signal.aborted) setRain({mm:regions.map((r,i) => rainWindow(grids[i],r,now)), at:Date.now()});
      }).catch(() => {
        if (!signal.aborted) setRain({mm:regions.map(() => null), at:0});
      });
    const check = () => {
      if (!document.hidden && Date.now() - now >= 300000) refresh(n => n + 1);
    };
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(check, 300000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [scope, tick]);

  const rows = regions.map((area, i) => {
    const group = scope.filter(f => f.area === area.name);
    const entries = group.map(f => results?.get(f.id));
    let flags = 0, checked = 0, unknown = 0, read = 0;
    const issues: string[] = [];
    entries.forEach((entry, j) => {
      if (!entry || typeof entry === 'string') return;
      read++;
      flags += entry.flags;
      checked += entry.checked;
      unknown += entry.unknown;
      for (const item of entry.issues) issues.push(group[j].id + ' · ' + item);
    });
    return {area, mm:rain?.mm[i], size:group.length, read, flags, checked, unknown, issues,
      denied:entries.includes('denied'), failed:entries.includes('failed')};
  }).sort((a,b) => b.flags - a.flags || a.area.name.localeCompare(b.area.name));
  const time = (stamp: number) => new Date(stamp).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', timeZone:'Asia/Yangon'});
  const unavailable = t('farmMap.common.unavailable');

  return <>
    {engine && <HarvestOverlay engine={engine} flagged={rows.filter(r => r.flags).map(r => r.area.name)} content={name => {
      const row = rows.find(r => r.area.name === name)!;
      return <>
        <strong>{name}</strong>
        <span>{t('watch.title')}</span>
        <p>{error ? unavailable : !loaded || !results ? '…' : !row.size ? t('watch.none') :
          t('watch.coverage',{n:row.read,total:row.size})}</p>
        {row.denied && <p>{t('watch.denied')}</p>}
        {row.failed && <p>{unavailable}</p>}
        {row.read > 0 && <p>{row.flags + row.checked + row.unknown === 0 ? t('watch.empty') :
          t('watch.lots',{flags:row.flags,checked:row.checked,unknown:row.unknown})}</p>}
        <p>{t('watch.rain')} · {row.mm == null ? '—' : row.mm + ' mm'}</p>
        <p>{t('watch.impact')}</p>
      </>;
    }} />}
    <header>
      <div><strong>{t('watch.tab')}</strong>
        <button type="button" onClick={() => { reload(); refresh(n => n + 1); }}>{t('farmMap.common.retry')}</button>
      </div>
      <p>{t('watch.scope')}</p>
      <p role="status">{error ? unavailable : !loaded || !results ? '…' : !scope.length ? t('watch.none') :
        t('watch.coverage', {n:rows.reduce((a,r) => a+r.read,0), total:scope.length})}
        {at && ' · ' + time(at) + ' MMT'}
      </p>
      {incomplete && <p>{t('watch.partial')}</p>}
      <p>{t('watch.rain')} · Open-Meteo {rain ? rain.mm.some(v => v !== null) ? time(rain.at) + ' MMT' : unavailable : '…'}</p>
      <p>{t('watch.group')}</p>
    </header>
    {rows.map(({area, mm, size, read, flags, checked, unknown, issues, denied, failed}) =>
      <article key={area.name} data-harvest-region={area.name} data-flagged={flags || undefined}>
        <button type="button" disabled={!engine}
          onClick={() => engine?.fly({ center:[area.lon,area.lat], zoom:7, duration:700 })}>
          <strong>{flags > 0 ? <TriangleAlert size={15} aria-hidden /> : <LocateFixed size={13} aria-hidden />} {area.name}</strong>
          <span><CloudRain size={14} aria-hidden />{mm === undefined ? '…' : mm === null ? '—' : mm + ' mm'}</span>
        </button>
        {error ? <p>{unavailable}</p> : !loaded || !results ? <p>…</p> : !size ? <p>{t('watch.none')}</p> :
          <>
            <p>{t('watch.coverage',{n:read,total:size})}</p>
            {denied && <p>{t('watch.denied')}</p>}
            {failed && <p>{unavailable}</p>}
            {read > 0 && (flags + checked + unknown === 0 ? <p>{t('watch.empty')}</p> :
              <>
                {flags > 0 && <details><summary>{t('watch.flagged',{n:flags})}</summary>
                  <ul>{issues.map((issue,i) => <li key={i}>{issue}</li>)}</ul>
                </details>}
                <p>{t('watch.lots',{flags,checked,unknown})}</p>
              </>)}
          </>}
      </article>)}
  </>;
}
