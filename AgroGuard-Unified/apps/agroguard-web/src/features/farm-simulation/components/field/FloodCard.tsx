import React, { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { getFarmWeather, getRisk, saveFloodReady, type FarmRisk, type RiverDay } from '../../lib/api.ts';
import { dayText, floodDay, floodNotice, riverDays, stillUseful } from '../../lib/floodNotice.ts';
import { effectsFor, toWeatherNow, weatherKey, type Fx } from '../../lib/farmview/weatherFx.ts';
import { tr, useLang } from '../../lib/i18n.ts';
import { riverMotion, type RiverMotion } from '../../lib/riverMotion.ts';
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

export interface FarmWeather {
  fx: Fx;
  time: string | undefined;
}

const WEATHER_EVERY_MS = 15 * 60_000;

/** Live weather at the farm. Null when there is none, so nothing is drawn that was not reported. */
export function useFarmWeather(farmId: string, online: boolean): FarmWeather | null {
  const [weather, setWeather] = useState<FarmWeather | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const read = () =>
      getFarmWeather(farmId, AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]))
        .then((envelope) => {
          const now = envelope.stale ? null : toWeatherNow(envelope);
          setWeather(now && { fx: effectsFor(now, false), time: envelope.time?.slice(11, 16) });
        })
        .catch(() => {
          if (!controller.signal.aborted) setWeather(null);
        });
    void read();
    const timer = window.setInterval(read, WEATHER_EVERY_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [farmId, online]);
  return weather;
}

export const isFloodWarning = ({ risk }: Outlook) => risk !== 'error' && (risk.level === 'watch' || risk.level === 'high');

const LAND = 62;
const HEIGHT = 108;
// The field sits at the flood mark, so water covers it only past 100%. Clamped to stay in the picture.
const level = (pct: number) => Math.max(50, Math.min(HEIGHT - 8, LAND + (100 - pct) * 0.4));

const tone = (day: RiverDay, watchPct: number) => (day.could > 100 ? 'flood' : day.could > watchPct ? 'watch' : 'low');

const WAVE = 32;
const surface = (height: number) => `M${-WAVE} 0${`q8 ${-height} 16 0t16 0`.repeat(13)}V${HEIGHT}H${-WAVE}z`;

function RiverScene({ day, watchPct, motion, along, rowing, my }: { day: RiverDay; watchPct: number; motion: RiverMotion; along: number; rowing: 0 | 1 | -1; my: boolean }) {
  const water = { transform: `translateY(${level(day.could)}px)` };
  const watch = level(watchPct);
  const wave = surface(motion.waveHeight);
  const style = {
    '--wave': `${motion.waveSeconds}s`,
    '--run': `${motion.direction * WAVE}px`,
    '--sway': `${motion.direction * motion.sway}deg`,
    '--stroke': rowing ? '0.45s' : '1.8s',
  } as CSSProperties;
  return (
    <div className="field-river" style={style} data-rain={motion.rain} aria-hidden="true">
      <svg viewBox={`0 0 328 ${HEIGHT}`}>
        <defs>
          <linearGradient id="field-sky" x2="0" y2="1">
            <stop stopColor={motion.rain === 'none' ? 'var(--yangon-day-top)' : 'var(--yangon-overcast-rain)'} />
            <stop offset="1" stopColor={motion.rain === 'none' ? 'var(--yangon-day-bottom)' : 'var(--yangon-cloud-rain)'} />
          </linearGradient>
          <clipPath id="field-above-land"><path d={`M150 0H328V${LAND + 2}H150z`} /></clipPath>
          <pattern id="field-rain" width="23" height="32" patternUnits="userSpaceOnUse" patternTransform={`rotate(${motion.direction * -Math.min(24, motion.sway * 3)})`}>
            <path d="M4 3v9M15 18v9" stroke="var(--yangon-white)" strokeWidth="1.3" strokeLinecap="round" />
          </pattern>
        </defs>
        <path d={`M0 0H328V${LAND}H0z`} fill="url(#field-sky)" />
        {[34, 150, 252].slice(0, motion.clouds).map((x, i) => (
          <g key={x} transform={`translate(${x} ${4 + i * 5}) scale(${0.6 - i * 0.08})`}>
            <path className="field-cloud" d="M14 32a11 11 0 0 1 1 -22a17 17 0 0 1 31 -4a14 14 0 0 1 24 6a10 10 0 0 1 5 20z" fill={motion.rain === 'none' ? 'var(--yangon-white)' : 'var(--yangon-overcast)'} />
          </g>
        ))}
        <path d={`M0 ${LAND - 10}q60 -8 120 -2t208 -4V${LAND}H0z`} fill="var(--yangon-hills)" />
        <Pagoda x={14} y={LAND - 1} size={0.42} />
        <path d={`M0 ${LAND - 2}H200V${HEIGHT}H0z`} fill="var(--yangon-bank-far)" />
        <path d={`M0 ${LAND - 2}H200v3H0z`} fill="var(--yangon-field-far)" />
        {motion.rain !== 'none' && <path className="field-rain" d={`M-20 -40H348V${HEIGHT}H-20z`} fill="url(#field-rain)" />}
        <g className="field-water" style={water}>
          <path className="field-wave is-back" d={wave} fill="var(--yangon-water-light)" />
          <path className="field-wave" d={wave} fill="var(--yangon-water)" />
        </g>

        <path d={`M150 ${HEIGHT}L186 ${LAND}H328V${HEIGHT}z`} fill="var(--yangon-earth)" />
        <path d={`M150 ${HEIGHT}L186 ${LAND}H328v5H188L154 ${HEIGHT}z`} fill="var(--yangon-field-near)" />
        {[200, 209, 218, 227, 236, 245].map((x) => (
          <path key={x} className="field-rice" d={`M${x} ${LAND}v-9M${x} ${LAND}l-3 -7M${x} ${LAND}l3 -7`} stroke="var(--yangon-palm-leaf)" strokeWidth="1.6" strokeLinecap="round" />
        ))}
        <StiltHouse x={280} y={LAND} size={0.86} />
        <Palm x={317} y={LAND} size={0.8} />
        <g clipPath="url(#field-above-land)">
          <g className="field-water" style={water} opacity="0.8"><path className="field-wave" d={wave} fill="var(--yangon-water)" /></g>
        </g>
        {motion.gusts && <g transform={motion.direction < 0 ? 'translate(328 0) scale(-1 1)' : undefined}><path className="field-gust" d="M0 14h46q8 0 8 -6t-7 -5M20 24h62q9 0 9 6t-7 5M150 18h40q7 0 7 -5" fill="none" stroke="var(--yangon-white)" strokeWidth="2" strokeLinecap="round" /></g>}

        <g className="field-water" style={water}>
          <g className="field-boat" style={{ transform: `translateX(${22 + along * 28}px)` }}>
            {rowing !== 0 && <path className="field-wake" d={rowing > 0 ? 'M-20 2h-9M-18 5h-14' : 'M20 2h9M18 5h14'} stroke="var(--yangon-white)" strokeWidth="1.4" strokeLinecap="round" />}
            <Rower x={0} y={-1} size={0.46} />
          </g>
        </g>
        <path d={`M128 36h8V${LAND}h-8z`} fill="var(--yangon-flood)" />
        <path d={`M128 ${LAND}h8V${watch}h-8z`} fill="var(--yangon-watch)" />
        <path d={`M128 ${watch}h8V${HEIGHT}h-8z`} fill="var(--yangon-white)" />
        <path d={`M128 36h8V${HEIGHT}h-8z`} fill="none" stroke="var(--yangon-ink)" />
        <path d={`M122 ${LAND}h20M122 ${watch}h20`} stroke="var(--yangon-ink)" strokeWidth="1.5" />
        <text x="119" y={LAND - 2} textAnchor="end">{my ? 'ရေကြီးမှတ်' : 'Flood'}</text>
        <text x="119" y={watch + 10} textAnchor="end">{my ? 'သတိမှတ်' : 'Watch'}</text>
      </svg>
    </div>
  );
}

function weatherText(weather: FarmWeather | null, my: boolean): string {
  const key = weather && weatherKey(weather.fx);
  if (!weather || !key) return my ? 'လက်ရှိ ရာသီဥတု မရသေးပါ။' : 'Live weather is not available right now.';
  const wind = weather.fx.windMs === null ? null : `${my ? 'လေ' : 'wind'} ${Math.round(weather.fx.windMs)} m/s`;
  return [`${my ? 'ယခု လယ်တွင်' : 'Now'}: ${[tr(key), wind].filter(Boolean).join(my ? '၊ ' : ', ')}`, weather.time].filter(Boolean).join(' · ');
}

function RiverStrip({ days, watchPct, start, weather, my }: { days: RiverDay[]; watchPct: number; start: number; weather: FarmWeather | null; my: boolean }) {
  const [at, setAt] = useState(start);
  const [rowing, setRowing] = useState<0 | 1 | -1>(0);
  useEffect(() => {
    if (!rowing) return;
    const rest = window.setTimeout(() => setRowing(0), 900);
    return () => clearTimeout(rest);
  }, [rowing, at]);
  const today = new Date().toLocaleDateString('en-CA');
  const name = (iso: string) => (iso === today ? (my ? 'ယနေ့' : 'Today') : floodDay(iso, my));
  const day = days[at];
  const text = dayText(day, watchPct, my);
  const isToday = day.date === today;
  return (
    <>
      <RiverScene day={day} watchPct={watchPct} motion={riverMotion(weather?.fx ?? null, isToday)} along={at / Math.max(days.length - 1, 1)} rowing={rowing} my={my} />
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
          onChange={(e) => {
            const next = Number(e.target.value);
            setRowing(next > at ? 1 : -1);
            setAt(next);
          }}
          aria-label={my ? 'နေ့ရက်အလိုက် မြစ်ရေ' : 'River by day'}
          aria-valuetext={`${name(day.date)}: ${text}`}
        />
      </div>
      <p className="field-days-ends"><b>{name(days[0].date)}</b><span>{my ? 'ရက်ရွှေ့ကြည့်ပါ' : 'Slide to see each day'}</span><span>{floodDay(days[days.length - 1].date, my)}</span></p>
      <p className="field-river-hint">{isToday ? weatherText(weather, my) : my ? 'မိုးနှင့်လေကို ယနေ့အတွက်သာ ပြသည်။' : 'Live rain and wind show on Today only.'}</p>
      <p className="field-river-hint">
        {my ? 'ဖြစ်နိုင်သော မြစ်ရေသာ၊ လယ်ရေအနက် မဟုတ်ပါ။' : 'Possible river level, not field depth.'}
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

export const FloodCard: React.FC<{ outlook: Outlook; weather: FarmWeather | null }> = ({ outlook: { risk, savedAt }, weather }) => {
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
        <RiverStrip key={days[0].date + peak} days={days} watchPct={risk.river!.watch_pct} start={notice.steps.length ? peak : 0} weather={weather} my={my} />
      )}
      {notice.steps.length > 0 && risk !== 'error' && <ReadyList key={risk.farm_id} risk={risk} saved={savedAt !== null} steps={notice.steps} my={my} />}
      <p>{notice.body}</p>
      {savedAt === null && notice.older && <p>{my ? 'ယခင် ခန့်မှန်းချက်ကို ပြထားသည်။ အသစ် မရသေးပါ။' : 'This is an earlier forecast. A new one could not be loaded.'}</p>}
    </section>
  );
};
