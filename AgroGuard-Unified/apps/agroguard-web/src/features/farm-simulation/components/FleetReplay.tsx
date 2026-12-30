import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useLang } from '../lib/i18n';
import type { FarmTarget } from '../lib/farmview/farmTarget';
import {
  applied,
  current,
  previewPosition,
  schedule,
  stepUnit,
  type Command,
  type Unit,
} from '../lib/fleetReplay';

type Props = { target: FarmTarget; active: boolean };

export function FleetReplay(props: Props) {
  const { kind, id, selectedId, contract } = props.target;
  return (
    <Run key={JSON.stringify([kind, id, selectedId, contract, props.target.fields])} {...props} />
  );
}

function Run({ target, active }: Props) {
  const lang = useLang();
  const t = (en: string, my: string) => (lang === 'my' ? my : en);
  const [count, setCount] = useState(1);
  const [capacity, setCapacity] = useState<8 | 20>(8);
  const [scope, setScope] = useState<'one' | 'all'>('one');
  const [transfer, setTransfer] = useState('');
  const [appliedSettings, setAppliedSettings] = useState('');
  const transferSeconds = scope === 'one' || transfer.trim() === '' ? null : Number(transfer);
  const settings = JSON.stringify([count, capacity, scope, transferSeconds]);
  const validTransfer =
    transferSeconds === null ||
    (Number.isFinite(transferSeconds) && transferSeconds >= 0 && transferSeconds <= 3600);
  const [units, setUnits] = useState<Unit[]>([]);
  const [blocked, setBlocked] = useState(false);
  const [index, setIndex] = useState(0);
  const [seek, setSeek] = useState<number | null>(null);
  const selected = units[index];
  const job = selected && current(selected);
  const lab = job?.lab;
  const running = units.some((u) => current(u)?.lab.running);
  useEffect(() => {
    const pause = () => setUnits((prev) => prev.map((u) => stepUnit(u, 'pause')));
    if (!active || document.hidden) {
      pause();
      return;
    }
    if (!running) return;
    const timer = window.setInterval(() => {
      setUnits((prev) => prev.map((unit) => stepUnit(unit, 'tick')));
    }, 50);
    document.addEventListener('visibilitychange', pause);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', pause);
    };
  }, [active, running]);

  function control(command: Command) {
    setSeek(null);
    setUnits((prev) => prev.map((unit, i) => (i === index ? stepUnit(unit, command) : unit)));
  }
  function start() {
    if (
      units.length &&
      !window.confirm(
        t(
          'Replace all virtual jobs and reset water totals?',
          'အလုပ်နှင့်ရေစာရင်းများကို အစမှပြန်စမလား။',
        ),
      )
    )
      return;
    const plan = validTransfer ? schedule(target, count, capacity, scope, transferSeconds) : null;
    setBlocked(!plan);
    if (!plan) return;
    setUnits(plan);
    setAppliedSettings(settings);
    setIndex(0);
    setSeek(null);
  }
  function status(unit: Unit) {
    const l = current(unit)?.lab;
    if (!l) return t('Idle', 'အားနေ');
    if (unit.cancelled) return t('Cancelled', 'ပယ်ဖျက်ပြီး');
    if (l.done) return t('Complete', 'ပြီးစီး');
    if (!l.online) return t('Simulated sensor offline', 'သရုပ်ပြ အာရုံခံကိရိယာ ပြတ်တောက်');
    if (!l.tank) return t('Refill needed', 'ရေပြန်ဖြည့်ရန်');
    if (!l.running) return t('Paused', 'ခေတ္တရပ်');
    if (unit.transferRemaining > 0) return t('Inter-field transfer', 'အကွက်ကြား ရွှေ့ပြောင်းနေ');
    return l.flow > 0 ? t('Applying water', 'ရေဖျန်းနေ') : t('In transit', 'ရွေ့လျားနေ');
  }
  const marker = lab && seek !== null ? previewPosition(lab, seek / 100) : lab;
  const points = lab?.route.flatMap((leg) => [leg.a, leg.b]) ?? [];
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  const span = Math.max(1, Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  return (
    <section className="wb-proposal" style={{ lineHeight: 1.7, overflowWrap: 'anywhere' }}>
      <h2>{t('Virtual fleet · Water only', 'ဒရုန်း သရုပ်ပြ · ရေသာ')}</h2>
      <p>
        {t(
          'One drone works through its queue in order. Multiple drones split the fields. Travel time is a user estimate. No equipment commands.',
          'တစ်စင်းလျှင် အကွက်စဉ်အလိုက်လုပ်သည်။ အများရှိပါက အကွက်ခွဲလုပ်သည်။ အကွက်ကြား ရွှေ့ချိန်သည် သင်သတ်မှတ်သော ယူဆချက်သာဖြစ်ပြီး တကယ့်ခရီးပုံစံ မဟုတ်ပါ။ စက်ပစ္စည်းသို့ အမိန့်မပို့ပါ။',
        )}
      </p>
      <div className="wb-tools aq-fleet-settings">
        <label>
          {t('Pending scope', 'သတ်မှတ်ရန် နယ်ပယ်')}
          <select
            className="wb-button"
            style={{ width: '100%' }}
            value={scope}
            onChange={(e) => setScope(e.target.value === 'one' ? 'one' : 'all')}
          >
            <option value="one">{target.selectedId}</option>
            <option value="all">{t('All mapped fields', 'မြေပုံရှိ အကွက်အားလုံး')}</option>
          </select>
        </label>
        <label>
          {t('Drones', 'ဒရုန်းအရေအတွက်')}
          <select
            className="wb-button"
            style={{ width: '100%' }}
            value={count}
            onChange={(e) => setCount(+e.target.value)}
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          {t('Tank', 'ရေကန်')}
          <select
            className="wb-button"
            style={{ width: '100%' }}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value === '8' ? 8 : 20)}
          >
            <option value="8">8 L</option>
            <option value="20">20 L</option>
          </select>
        </label>
        {scope === 'all' && (
          <label>
            {t('Transfer per move (s)', 'အကွက်ကြားရွှေ့ချိန် (စက္ကန့်)')}
            <input
              type="number"
              min="0"
              max="3600"
              step="any"
              value={transfer}
              placeholder={t('Excluded', 'မပါဝင်ပါ')}
              aria-describedby="aq-transfer-help"
              aria-invalid={!validTransfer}
              onChange={(e) => setTransfer(e.target.value)}
            />
          </label>
        )}
        <button className="wb-primary" disabled={!active || !validTransfer} onClick={start}>
          {t('Apply and replay', 'သတ်မှတ်ပြီး စတင်ပါ')}
        </button>
      </div>
      {scope === 'all' && (
        <p id="aq-transfer-help" role={validTransfer ? undefined : 'alert'}>
          {t(
            'Enter 0–3600 seconds between fields or leave blank to exclude travel.',
            'အကွက်ကြားရွှေ့ချိန် 0–3600 စက္ကန့် ထည့်ပါ။ ခရီးချိန်မထည့်ရန် ကွက်လပ်ထားပါ။',
          )}
        </p>
      )}
      {units.length > 0 && settings !== appliedSettings && (
        <p role="status">
          {t(
            'Pending settings changed. Replay still uses the applied settings below.',
            'သတ်မှတ်ချက်အသစ်များ မသုံးရသေးပါ။ အောက်ပါ ပြသမှုသည် ယခင်သတ်မှတ်ချက်များကို သုံးနေသည်။',
          )}
        </p>
      )}
      {blocked && (
        <p role="alert">
          {t(
            'Check field selection, boundary or contract. Changes were not applied.',
            'လယ်ကွက်၊ နယ်နိမိတ် သို့မဟုတ် စာချုပ်ကို စစ်ပါ။ မပြောင်းလဲပါ။',
          )}
        </p>
      )}
      <div className="wb-actions aq-fleet-units">
        {units.map((u, i) => (
          <button
            key={i}
            aria-pressed={index === i}
            className="wb-button"
            onClick={() => {
              setIndex(i);
              setSeek(null);
            }}
          >
            {index === i && <Check size={16} aria-hidden />}
            {t('Drone', 'ဒရုန်း')} {i + 1} · {status(u)}
          </button>
        ))}
      </div>
      {job && lab && marker && (
        <>
          <strong>
            {job.id} · {selected.index + 1}/{selected.jobs.length} · {status(selected)}
          </strong>
          <p>
            {selected.transferSeconds === null
              ? t(
                  'Applied scenario: inter-field travel excluded',
                  'အသုံးပြုထားသော သရုပ်ပြမှု - အကွက်ကြား ခရီးချိန်မပါ',
                )
              : `${t('User-assumed transfer per move', 'တစ်ကြိမ်ရွှေ့ရန် သင်ယူဆသောအချိန်')}: ${selected.transferSeconds} ${t('seconds', 'စက္ကန့်')}`}
          </p>
          {selected.jobs.length > 1 && selected.transferSeconds !== null && (
            <p>
              {t('Transfer remaining', 'ရွှေ့ချိန်လက်ကျန်')} {selected.transferRemaining.toFixed(2)}{' '}
              {t('seconds', 'စက္ကန့်')} · {t('Transfer elapsed', 'ရွှေ့ချိန်ကုန်ဆုံးပြီး')}{' '}
              {selected.travelElapsed.toFixed(2)} {t('seconds', 'စက္ကန့်')}
            </p>
          )}
          <p>
            {t('Simulated active time', 'သရုပ်ပြ လှုပ်ရှားချိန်')}{' '}
            {(
              selected.travelElapsed + selected.jobs.reduce((sum, j) => sum + j.lab.elapsed, 0)
            ).toFixed(2)}{' '}
            {t('seconds', 'စက္ကန့်')}
          </p>
          <p>
            {t('Water left', 'ရေလက်ကျန်')} {lab.tank.toFixed(2)} / {lab.capacity} L ·{' '}
            {lab.flow.toFixed(2)} L/min
          </p>
          <p>
            {t('Applied', 'ဖျန်းပြီး')} {applied(selected).toFixed(2)} L ·{' '}
            {t('Refills', 'ပြန်ဖြည့်အကြိမ်')} {selected.refills}
          </p>
          <svg
            aria-hidden="true"
            style={{ width: '100%', height: 160, background: 'var(--surface-sunken)' }}
            viewBox={`${Math.min(...xs) - span * 0.05} ${Math.min(...zs) - span * 0.05} ${span * 1.1} ${span * 1.1}`}
          >
            {lab.route.map((leg, i) => (
              <line
                key={i}
                x1={leg.a[0]}
                y1={leg.a[1]}
                x2={leg.b[0]}
                y2={leg.b[1]}
                stroke={leg.work ? 'var(--accent)' : 'currentColor'}
                opacity={i < lab.leg ? 1 : 0.38}
                strokeWidth={span * 0.009}
              />
            ))}
            {selected.transferRemaining === 0 && (
              <circle cx={marker.x} cy={marker.z} r={span * 0.03} fill="currentColor" />
            )}
          </svg>
          {!lab.done && !selected.cancelled && (
            <div className="wb-actions">
              {lab.online && (
                <button
                  className="wb-primary"
                  onClick={() => control(!lab.tank ? 'refill' : lab.running ? 'pause' : 'resume')}
                >
                  {!lab.tank
                    ? t('Refill', 'ရေဖြည့်ပါ')
                    : lab.running
                      ? t('Pause', 'ခေတ္တရပ်')
                      : t('Resume', 'ဆက်လုပ်ပါ')}
                </button>
              )}
              <button
                className="wb-button"
                onClick={() => control(lab.online ? 'disconnect' : 'reconnect')}
              >
                {lab.online
                  ? t('Disconnect sensor', 'အာရုံခံကိရိယာ ဖြုတ်ပါ')
                  : t('Reconnect', 'ပြန်ချိတ်ပါ')}
              </button>
              <button className="wb-button" onClick={() => control('cancel')}>
                {t('Cancel queue', 'အလုပ်စဉ် ပယ်ဖျက်ပါ')}
              </button>
            </div>
          )}
          {!lab.running && selected.transferRemaining === 0 && (
            <label>
              {t('Preview position only', 'နေရာကြိုကြည့်ရန်သာ')}
              <input
                style={{ width: '100%' }}
                type="range"
                min="0"
                max="100"
                value={seek ?? (lab.distance / lab.total) * 100}
                onChange={(e) => setSeek(+e.target.value)}
              />
            </label>
          )}
          {selected.jobs.length > selected.index + 1 && !selected.cancelled && (
            <p>
              {t('Waiting', 'စောင့်နေသည်')} ·{' '}
              {selected.jobs
                .slice(selected.index + 1)
                .map((j) => j.id)
                .join(', ')}
            </p>
          )}
        </>
      )}
    </section>
  );
}
