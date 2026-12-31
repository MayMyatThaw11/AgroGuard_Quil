import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getRisk, saveFloodReady, type FarmRisk, type RiverDay } from '../../lib/api.ts';
import { dayText, floodDay, floodNotice, riverDays, stillUseful } from '../../lib/floodNotice.ts';
import { useLang } from '../../lib/i18n.ts';
import { FLOOD_OUTLOOK } from '../../lib/session.ts';
import { Pagoda, Palm, Rower, StiltHouse } from '../yangon/DeltaScene.tsx';
import './floodCard.css';

export interface Outlook {
  risk: FarmRisk | 'error';
  /** Set when this is the copy kept on the phone, because no new one could be loaded. */
  savedAt: number | null;
}

type Saved = { farmId: string; risk: FarmRisk; at: number };

function readSaved(farmId: string): Outlook | null {
  try {
    const saved: Saved | null = JSON.parse(localStorage.getItem(FLOOD_OUTLOOK) ?? 'null');
    if (saved?.farmId !== farmId || !stillUseful(saved.risk, saved.at, new Date())) return null;
    return { risk: saved.risk, savedAt: saved.at };
  } catch {
    // Blocked or damaged storage is the same as no saved copy.
    return null;
  }
}

function save(farmId: string, risk: FarmRisk, at = Date.now()) {
  try {
    localStorage.setItem(FLOOD_OUTLOOK, JSON.stringify({ farmId, risk, at }));
  } catch {
    // The outlook still shows until the page closes.
  }
}

export function useFlood(farmId: string, online: boolean): Outlook | null {
  const [loaded, setLoaded] = useState<(Outlook & { farmId: string }) | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const saved = readSaved(farmId);
    if (saved) setLoaded((now) => (now?.farmId === farmId && now.risk !== 'error' ? now : { farmId, ...saved }));
    getRisk(farmId, AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]))
      .then((risk) => {
        if (risk.level !== 'unknown') save(farmId, risk);
        const kept = risk.level === 'unknown' ? readSaved(farmId) : null;
        setLoaded({ farmId, ...(kept ?? { risk, savedAt: null }) });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ farmId, ...(readSaved(farmId) ?? { risk: 'error', savedAt: null }) });
      });
    return () => controller.abort();
  }, [farmId, online]);
  return loaded?.farmId === farmId ? loaded : null;
}

export const isFloodWarning = ({ risk }: Outlook) => risk !== 'error' && (risk.level === 'watch' || risk.level === 'high');

const LAND = 62;
const HEIGHT = 108;
// The field sits at the flood mark, so water covers it only past 100%. Clamped to stay in the picture.
const level = (pct: number) => Math.max(50, Math.min(HEIGHT - 8, LAND + (100 - pct) * 0.4));

const tone = (day: RiverDay, watchPct: number) => (day.could > 100 ? 'flood' : day.could > watchPct ? 'watch' : 'low');

function RiverScene({ day, watchPct, my }: { day: RiverDay; watchPct: number; my: boolean }) {
  const water = { transform: `translateY(${level(day.could)}px)` };
  const watch = level(watchPct);
  return (
    <svg className="field-river" viewBox={`0 0 328 ${HEIGHT}`} aria-hidden="true">
      <defs>
        <linearGradient id="field-sky" x2="0" y2="1">
          <stop stopColor="var(--yangon-day-top)" />
          <stop offset="1" stopColor="var(--yangon-day-bottom)" />
        </linearGradient>
        <clipPath id="field-above-land"><path d={`M150 0H328V${LAND + 2}H150z`} /></clipPath>
      </defs>
      <path d={`M0 0H328V${LAND}H0z`} fill="url(#field-sky)" />
      <path d={`M0 ${LAND - 10}q60 -8 120 -2t208 -4V${LAND}H0z`} fill="var(--yangon-hills)" />
      <Pagoda x={14} y={LAND - 1} size={0.42} />
      <path d={`M0 ${LAND - 2}H200V${HEIGHT}H0z`} fill="var(--yangon-bank-far)" />
      <path d={`M0 ${LAND - 2}H200v3H0z`} fill="var(--yangon-field-far)" />
      <path className="field-water" style={water} d={`M0 0H328V${HEIGHT}H0z`} fill="var(--yangon-water)" />
      <path className="field-water" style={water} d="M0 0H328v2H0z" fill="var(--yangon-water-light)" />

      <path d={`M150 ${HEIGHT}L186 ${LAND}H328V${HEIGHT}z`} fill="var(--yangon-earth)" />
      <path d={`M150 ${HEIGHT}L186 ${LAND}H328v5H188L154 ${HEIGHT}z`} fill="var(--yangon-field-near)" />
      <path d={[200, 209, 218, 227, 236, 245].map((x) => `M${x} ${LAND}v-9M${x} ${LAND}l-3 -7M${x} ${LAND}l3 -7`).join('')} stroke="var(--yangon-palm-leaf)" strokeWidth="1.6" strokeLinecap="round" />
      <StiltHouse x={280} y={LAND} size={0.86} />
      <Palm x={317} y={LAND} size={0.8} />
      <g clipPath="url(#field-above-land)">
        <path className="field-water" style={water} d={`M0 0H328V${HEIGHT}H0z`} fill="var(--yangon-water)" opacity="0.8" />
      </g>

      <path d={`M128 36h8V${LAND}h-8z`} fill="var(--yangon-flood)" />
      <path d={`M128 ${LAND}h8V${watch}h-8z`} fill="var(--yangon-watch)" />
      <path d={`M128 ${watch}h8V${HEIGHT}h-8z`} fill="var(--yangon-white)" />
      <path d={`M128 36h8V${HEIGHT}h-8z`} fill="none" stroke="var(--yangon-ink)" />
      <path d={`M122 ${LAND}h20M122 ${watch}h20`} stroke="var(--yangon-ink)" strokeWidth="1.5" />
      <text x="119" y={LAND - 2} textAnchor="end">{my ? 'ရေကြီးမှတ်' : 'Flood'}</text>
      <text x="119" y={watch + 10} textAnchor="end">{my ? 'သတိမှတ်' : 'Watch'}</text>
      <g className="field-water" style={water}><Rower x={42} y={-2} size={0.46} /></g>
    </svg>
  );
}

function RiverStrip({ days, watchPct, start, my }: { days: RiverDay[]; watchPct: number; start: number; my: boolean }) {
  const [at, setAt] = useState(start);
  const today = new Date().toLocaleDateString('en-CA');
  const name = (iso: string) => (iso === today ? (my ? 'ယနေ့' : 'Today') : floodDay(iso, my));
  const day = days[at];
  const text = dayText(day, watchPct, my);
  return (
    <>
      <RiverScene day={day} watchPct={watchPct} my={my} />
      <p className={`field-river-day is-${tone(day, watchPct)}`}><b>{name(day.date)}</b> {text}</p>
      <div className="field-days">
        <div aria-hidden="true">
          {days.map((d, i) => (
            <i key={d.date} className={`is-${tone(d, watchPct)}`} data-on={i === at} style={{ height: `${Math.max(16, Math.min(d.could, 130) / 1.3)}%` }} />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={days.length - 1}
          value={at}
          onChange={(e) => setAt(Number(e.target.value))}
          aria-label={my ? 'နေ့ရက်အလိုက် မြစ်ရေ' : 'River by day'}
          aria-valuetext={`${name(day.date)}: ${text}`}
        />
      </div>
      <p className="field-days-ends"><b>{name(days[0].date)}</b><span>{my ? 'ရက်ရွှေ့ကြည့်ပါ' : 'Slide to see each day'}</span><span>{floodDay(days[days.length - 1].date, my)}</span></p>
      <p className="field-river-hint">
        {my ? 'အနီးရှိ မြစ်ရေ အမြင့်ဆုံး ရောက်နိုင်သည့် ပမာဏကို ပြသည်။ သင့်လယ်ရေအနက် မဟုတ်ပါ။' : 'How high the river near you could get. Not the water depth on your field.'}
      </p>
    </>
  );
}

const READY = 'agriquill.floodReady.v1';

/** Ticks that have not reached the server yet. They win over the server's copy until they are sent. */
function unsentTicks(farmId: string): string[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(READY) ?? 'null');
    return saved?.farmId === farmId && Array.isArray(saved.done) ? saved.done : null;
  } catch {
    // Blocked or damaged storage only loses unsent ticks, never the warning.
    return null;
  }
}

function keepUnsent(farmId: string, done: string[] | null) {
  try {
    if (done) localStorage.setItem(READY, JSON.stringify({ farmId, done }));
    else localStorage.removeItem(READY);
  } catch {
    // The tick still shows, and the next change sends it again.
  }
}

function ReadyList({ risk, saved, steps, my }: { risk: FarmRisk; saved: boolean; steps: { id: string; text: string }[]; my: boolean }) {
  const farmId = risk.farm_id;
  const [done, setDone] = useState(() => unsentTicks(farmId) ?? risk.ready?.done ?? []);
  const [sent, setSent] = useState(false);
  const latest = useRef(0);
  const line = useRef<Promise<unknown>>(Promise.resolve());

  const send = useCallback((ticks: string[]) => {
    const turn = ++latest.current;
    keepUnsent(farmId, ticks);
    setSent(false);
    // One at a time, so an older set of ticks can never land after a newer one.
    line.current = line.current
      .then(() => saveFloodReady(farmId, ticks))
      .then((ready) => {
        if (turn !== latest.current) return;
        keepUnsent(farmId, null);
        const kept = readSaved(farmId);
        if (kept?.savedAt && kept.risk !== 'error') save(farmId, { ...kept.risk, ready }, kept.savedAt);
        setSent(true);
      })
      .catch(() => {
        if (turn === latest.current) setSent(false);
      });
  }, [farmId]);

  // Runs for each new outlook, which also arrives when the phone is back online.
  useEffect(() => {
    const unsent = unsentTicks(farmId);
    if (saved) setSent(!unsent);
    else if (unsent || !risk.ready) send(unsent ?? []);
    else setSent(true);
  }, [farmId, risk, saved, send]);

  const toggle = (id: string) => {
    const next = done.includes(id) ? done.filter((d) => d !== id) : [...done, id];
    setDone(next);
    send(next);
  };
  return (
    <>
      <ul className="field-ready">
        {steps.map((s) => (
          <li key={s.id}>
            <label>
              <input type="checkbox" checked={done.includes(s.id)} onChange={() => toggle(s.id)} />
              <span>{s.text}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="field-ready-sent" role="status">
        {sent
          ? my ? 'IT အဖွဲ့က သင့်ပြင်ဆင်မှုကို မြင်ရသည်။' : 'The IT team can see your progress.'
          : my ? 'ဖုန်းတွင် သိမ်းထားသည်။ အင်တာနက်ရလျှင် IT အဖွဲ့ထံ ပို့မည်။' : 'Saved on this phone. It goes to the IT team when you have a signal.'}
      </p>
    </>
  );
}

export const FloodCard: React.FC<{ outlook: Outlook }> = ({ outlook: { risk, savedAt } }) => {
  const my = useLang() === 'my';
  const notice = floodNotice(risk, my);
  const days = risk === 'error' || notice.tone === 'unknown' ? [] : riverDays(risk, new Date());
  // Open on the day the river could be highest: the first risky day alone can look calm.
  const peak = days.reduce((top, d, i) => (d.could > days[top].could ? i : top), 0);
  return (
    <section className={`ops-task field-flood is-${notice.tone} mb-4`} aria-labelledby="flood-title">
      <h2 id="flood-title" className="field-step-title">{notice.title}</h2>
      {notice.left && <p className="field-flood-left">{notice.left}</p>}
      {savedAt !== null && (
        <p className="field-flood-saved">
          {my ? 'ဖုန်းတွင် သိမ်းထားသော ခန့်မှန်းချက်' : 'Forecast saved on this phone'}{' '}
          <time dateTime={new Date(savedAt).toISOString()}>{new Date(savedAt).toLocaleString(my ? 'my-MM' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</time>
        </p>
      )}
      {risk !== 'error' && days.length > 0 && (
        <RiverStrip key={days[0].date + peak} days={days} watchPct={risk.river!.watch_pct} start={notice.steps.length ? peak : 0} my={my} />
      )}
      {notice.steps.length > 0 && risk !== 'error' && <ReadyList key={risk.farm_id} risk={risk} saved={savedAt !== null} steps={notice.steps} my={my} />}
      <p>{notice.body}</p>
      {savedAt === null && notice.older && <p>{my ? 'ယခင် ခန့်မှန်းချက်ကို ပြထားသည်။ အသစ် မရသေးပါ။' : 'This is an earlier forecast. A new one could not be loaded.'}</p>}
    </section>
  );
};
