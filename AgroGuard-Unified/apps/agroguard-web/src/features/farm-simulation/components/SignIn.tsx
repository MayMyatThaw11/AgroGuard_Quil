import React, { lazy, Suspense, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Compass,
  Eye,
  EyeOff,
  FileCheck2,
  Loader2,
  Moon,
  ShieldCheck,
  Sprout,
  Sun,
  WifiOff,
} from 'lucide-react';
import signinPaddiesBg from '../assets/signin-paddies.jpg';
import signinAerialBg from '../assets/signin-aerial-paddies.jpg';
import { useLang } from '../lib/i18n.ts';
import { signIn } from '../lib/session.ts';
import { useTheme } from '../lib/useTheme.ts';
import { LanguagePicker } from './field/LanguagePicker.tsx';

const ClaimForm = lazy(() => import('./farmmap/ProducerSwitch.tsx').then((m) => ({ default: m.ClaimForm })));

const CONTACT: string = (import.meta.env?.VITE_TRIAL_CONTACT ?? '').trim();

interface ExampleParcel {
  id: string;
  label: string;
  variety: string;
  areaHa: string;
  depthCm: number;
  status: 'awd' | 'irrigate';
  nextEn: string;
  nextMy: string;
  path: string;
  cx: number;
  cy: number;
}

const EXAMPLE_PARCELS: readonly ExampleParcel[] = [
  {
    id: 'F-01',
    label: 'F-01 · AWD',
    variety: 'Sin Thu Kha',
    areaHa: '2.4 ha',
    depthCm: -8.5,
    status: 'awd',
    nextEn: 'Hold dry-down (2d)',
    nextMy: 'ရေထိန်းထားရန် (၂ ရက်)',
    path: 'M 148 92 Q 198 60 242 78 L 220 128 Q 180 120 144 128 Z',
    cx: 192,
    cy: 98,
  },
  {
    id: 'F-02',
    label: 'F-02',
    variety: 'Paw San Hmwe',
    areaHa: '1.8 ha',
    depthCm: 2.0,
    status: 'awd',
    nextEn: 'Normal standing water',
    nextMy: 'ပုံမှန်ရေအနက်',
    path: 'M 74 8 L 152 8 L 142 58 Q 100 66 78 38 Z',
    cx: 112,
    cy: 34,
  },
  {
    id: 'F-03',
    label: 'F-03',
    variety: 'Manaw Thukha',
    areaHa: '2.1 ha',
    depthCm: -4.0,
    status: 'awd',
    nextEn: 'Monitor tube tomorrow',
    nextMy: 'မနက်ဖြန် ရေပြွန်စစ်ရန်',
    path: 'M 284 12 L 356 26 L 336 92 L 268 74 Z',
    cx: 312,
    cy: 52,
  },
  {
    id: 'F-04',
    label: 'F-04',
    variety: 'Sin Thu Kha',
    areaHa: '1.6 ha',
    depthCm: -6.0,
    status: 'awd',
    nextEn: 'Safe AWD dry-down',
    nextMy: 'ဘေးကင်း AWD အဆင့်',
    path: 'M 222 138 L 288 158 L 270 228 L 210 214 Z',
    cx: 248,
    cy: 182,
  },
  {
    id: 'F-05',
    label: 'F-05',
    variety: 'Paw San Yin',
    areaHa: '1.9 ha',
    depthCm: -14.2,
    status: 'irrigate',
    nextEn: 'Irrigate soon (-15 cm limit)',
    nextMy: 'ရေသွင်းရန်နီး (-၁၅ စင်တီမီတာ)',
    path: 'M 116 142 Q 174 124 214 134 L 204 186 Q 156 196 122 180 Z',
    cx: 166,
    cy: 158,
  },
];

const PILLARS_EN = [
  {
    icon: WifiOff,
    title: 'Offline-first field capture',
    body: 'Save tube depth and field notes without signal; sync once per reading when back online.',
  },
  {
    icon: ShieldCheck,
    title: 'Role-scoped workspaces',
    body: 'Farmers see only their assigned farm; buyers open procurement directly without map overhead.',
  },
  {
    icon: FileCheck2,
    title: 'Verifiable record chain',
    body: 'Every reading, assignment change, and order selection is stamped and auditable.',
  },
];

const PILLARS_MY = [
  {
    icon: WifiOff,
    title: 'အင်တာနက်မရှိဘဲ မှတ်တမ်းတင်နိုင်သည်',
    body: 'ဖုန်းတွင် လုံခြုံစွာသိမ်းဆည်းပြီး လိုင်းပြန်ရချိန်တွင် တစ်ကြိမ်စီ ပို့ပေးပါသည်။',
  },
  {
    icon: ShieldCheck,
    title: 'တာဝန်အလိုက် သီးသန့်ဝင်ခွင့်',
    body: 'လယ်သမားများသည် မိမိလယ်ယာကိုသာ တွေ့မြင်ရပြီး ဝယ်ယူသူများသည် ဈေးကွက်သို့ တိုက်ရိုက်ဝင်နိုင်သည်။',
  },
  {
    icon: FileCheck2,
    title: 'စစ်ဆေးနိုင်သော မှတ်တမ်းကွင်းဆက်',
    body: 'တိုင်းတာချက်၊ ခွင့်ပြုချက်နှင့် အော်ဒါတိုင်းကို အချိန်နှင့်တကွ မှတ်တမ်းတင်ထားသည်။',
  },
];

/** Map depth in [-15, +5] cm to [0, 100]% along the AWD tube gauge. */
function depthPercent(cm: number): number {
  const clamped = Math.max(-15, Math.min(5, cm));
  return Math.round(((clamped + 15) / 20) * 100);
}

export const SignIn: React.FC<{ onSignedIn: () => void }> = ({ onSignedIn }) => {
  const my = useLang() === 'my';
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [reveal, setReveal] = useState(false);
  const [selling, setSelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string>('F-01');
  const { theme, toggle } = useTheme();

  const parcel = EXAMPLE_PARCELS.find((p) => p.id === selectedId) ?? EXAMPLE_PARCELS[0];
  const pillars = my ? PILLARS_MY : PILLARS_EN;
  const contactHref = CONTACT.includes('@') ? `mailto:${CONTACT}` : CONTACT.startsWith('http') ? CONTACT : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    signIn(name, code)
      .then(onSignedIn)
      .catch((err: unknown) => {
        setError(
          err instanceof Error
            ? err.message
            : my
              ? 'ဝန်ဆောင်မှုသို့ မချိတ်ဆက်နိုင်ပါ'
              : 'Could not reach the farm service'
        );
      })
      .finally(() => setBusy(false));
  };

  return (
    <main
      className="si-root"
      data-si-theme={theme}
      style={{ '--si-backdrop': `url(${signinPaddiesBg})` } as React.CSSProperties}
    >
      <div className="si-shell">
        <header className="si-header">
          <div className="si-brand-pill">
            <span className="si-mark" aria-hidden="true">
              <Sprout size={16} strokeWidth={2.1} />
            </span>
            <span className="si-word">AgriQill</span>
            <span className="si-badge-sub">{my ? 'လယ်ယာစနစ်' : 'Field OS'}</span>
          </div>

          <div className="si-header-controls">
            <div className="si-lang-pill">
              <LanguagePicker />
            </div>
            <button
              type="button"
              className="si-theme"
              onClick={toggle}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            >
              {theme === 'dark' ? <Sun size={16} strokeWidth={1.9} /> : <Moon size={16} strokeWidth={1.9} />}
            </button>
          </div>
        </header>

        <div className="si-grid">
          {/* Sign-in column comes FIRST in DOM so mobile renders the login form right at the top */}
          <section className="si-auth-col" aria-label={my ? 'ဝင်ရောက်ရန်' : 'Sign in'}>
            <div className="si-card">
              <div className="si-card-head">
                <h1 id="si-form-title" className="si-title">
                  {my ? 'သင့်လယ်ယာသို့ ဝင်ရောက်ပါ' : 'Sign in'}
                </h1>
                <p className="si-subtitle">
                  {my
                    ? 'လယ်ယာတာဝန်ခံပေးထားသော အမည်နှင့် ဝင်ရောက်ကုဒ်ကို ထည့်ပါ။'
                    : 'Use the name and access code assigned by your farm or team.'}
                </p>
              </div>

              <form className="si-form" onSubmit={submit} aria-labelledby="si-form-title">
                <div className="si-row">
                  <label className="si-label" htmlFor="si-name">
                    {my ? 'သင့်အမည်' : 'Your name'}
                  </label>
                  <input
                    id="si-name"
                    className="si-input"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="words"
                    placeholder={my ? 'ဥပမာ - Ann' : 'e.g. Ann'}
                    maxLength={80}
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <div className="si-row">
                  <div className="si-label-row">
                    <label className="si-label" htmlFor="si-code">
                      {my ? 'ဝင်ရောက်ကုဒ်' : 'Access code'}
                    </label>
                    <span className="si-code-hint" aria-hidden="true">
                      AQ-XXXX
                    </span>
                  </div>
                  <div className="si-input-wrap">
                    <input
                      id="si-code"
                      className="si-input has-toggle"
                      type={reveal ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder={my ? 'ဝင်ရောက်ကုဒ် ထည့်ပါ' : 'Enter access code'}
                      maxLength={120}
                      required
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                    <button
                      type="button"
                      className="si-reveal"
                      onClick={() => setReveal((v) => !v)}
                      aria-label={reveal ? 'Hide the access code' : 'Show the access code'}
                      aria-pressed={reveal}
                    >
                      {reveal ? <EyeOff size={18} strokeWidth={1.8} /> : <Eye size={18} strokeWidth={1.8} />}
                    </button>
                  </div>
                </div>

                <div className="si-offline-note">
                  <span>
                    {my
                      ? 'ပထမဆုံး အင်တာနက်ချိတ်ပြီး ဝင်ပါ။ မျှဝေသုံးသော ဖုန်းတွင် အလုပ်ပြီးလျှင် ထွက်ပါ။'
                      : 'Sign in online first. On a shared phone, sign out when you finish.'}
                  </span>
                </div>

                {error ? (
                  <p className="si-error" role="alert">
                    <AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
                    <span>{error}</span>
                  </p>
                ) : null}

                <button type="submit" className="si-submit" disabled={busy}>
                  {busy ? <Loader2 size={17} strokeWidth={2} className="si-spin" aria-hidden="true" /> : null}
                  <span>{busy ? (my ? 'ဝင်ရောက်နေသည်…' : 'Signing in…') : my ? 'ဝင်ရောက်ရန်' : 'Sign in'}</span>
                </button>
              </form>
            </div>

            <details className="si-seller" onToggle={(e) => setSelling(e.currentTarget.open)}>
              <summary>{my ? 'လယ်သမားကတ်ဖြင့် ရောင်းရန်' : 'Sell with a farmer card'}</summary>
              <p>{my ? 'သမဝါယမ ပေးထားသော ကတ်ပေါ်ရှိ နံပါတ်နှင့် ကုဒ်ကို ထည့်ပါ။' : 'Enter the number and code printed on the card from your cooperative.'}</p>
              {selling ? (
                <Suspense fallback={<p role="status">{my ? 'ဖွင့်နေပါသည်…' : 'Opening…'}</p>}>
                  <ClaimForm onClaimed={onSignedIn} />
                </Suspense>
              ) : null}
            </details>

            <a className="si-demo" href="#example-farm">
              <span className="si-demo-icon" aria-hidden="true">
                <Compass size={18} strokeWidth={1.9} />
              </span>
              <span className="si-demo-text">
                <strong>{my ? 'နမူနာလယ်ယာကို ကြည့်ရန်' : 'Explore read-only demo farm'}</strong>
                <small>{my ? 'ဝင်ရောက်ကုဒ်မလိုဘဲ လေ့လာနိုင်သည်' : 'Compare sample water readings without signing in'}</small>
              </span>
              <ArrowRight size={17} strokeWidth={1.9} aria-hidden="true" />
            </a>

            <p className="si-help">
              {my
                ? 'ဝင်ရောက်ကုဒ် မရှိသေးပါက သင့်လယ်ယာတာဝန်ခံထံ တောင်းခံပါ'
                : 'Need an access code? Ask your farm administrator'}
              {CONTACT ? (
                <>
                  {' '}
                  {my ? 'သို့မဟုတ်' : 'or'}{' '}
                  {contactHref ? <a href={contactHref}>{CONTACT}</a> : CONTACT}
                </>
              ) : null}
              .
            </p>
          </section>

          {/* Hero, interactive example AWD showcase & value pillars: left on desktop, below login on mobile */}
          <section className="si-story-col" aria-label={my ? 'AgriQill ခြုံငုံဖော်ပြချက်' : 'AgriQill Farm Sim overview'}>
            <div className="si-hero-copy">
              <h2 className="si-hero-title">
                {my
                  ? 'လယ်ကွင်းမှတ်တမ်းနှင့် ဆုံးဖြတ်ချက်များကို တိကျစွာ ထိန်းသိမ်းပါ။'
                  : 'Check water levels by plot'}
              </h2>
              <p className="si-hero-sub">
                {my
                  ? 'လိုင်းအားနည်းသော ဒေသများရှိ လယ်သမား၊ ဝယ်ယူသူနှင့် တာဝန်ခံများအတွက်။'
                  : 'Select a plot below to see an example tube reading. These values are simulated.'}
              </p>
            </div>

            <div className="si-showcase" id="example-farm" tabIndex={-1}>
              <div className="si-showcase-head">
                <span className="si-showcase-tag">
                  {my ? 'နမူနာပြသမှု · AWD ရေပြွန်' : 'Example preview · AWD tube'}
                </span>
                <div className="si-showcase-legend" aria-hidden="true">
                  <span className="si-leg is-awd">
                    <i /> {my ? 'AWD ပုံမှန်' : 'AWD Active'}
                  </span>
                  <span className="si-leg is-warn">
                    <i /> {my ? 'ရေသွင်းရန်နီး' : 'Irrigate Soon'}
                  </span>
                </div>
              </div>

              <div className="si-showcase-body">
                <div
                  className="si-parcel-map"
                  style={{ '--si-aerial': `url(${signinAerialBg})` } as React.CSSProperties}
                >
                  <svg viewBox="0 0 440 250" className="si-parcel-svg" role="img" aria-label="Interactive example Myanmar aerial paddy parcels">
                    {EXAMPLE_PARCELS.map((item) => {
                      const active = item.id === parcel.id;
                      const pillW = item.id === 'F-01' ? 84 : 62;
                      return (
                        <g
                          key={item.id}
                          className={`si-p-poly is-${item.status}${active ? ' is-selected' : ''}`}
                          onClick={() => setSelectedId(item.id)}
                          role="button"
                          tabIndex={0}
                          aria-label={`${item.id} ${item.depthCm} cm`}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedId(item.id);
                            }
                          }}
                        >
                          <path d={item.path} />
                          <rect
                            x={item.cx - pillW / 2}
                            y={item.cy - 16}
                            width={pillW}
                            height={30}
                            rx={7}
                            className="si-p-pill"
                          />
                          <text x={item.cx} y={item.cy - 4} className="si-p-id">
                            {item.id === 'F-01' ? 'F-01 · AWD' : item.id}
                          </text>
                          <text x={item.cx} y={item.cy + 9} className="si-p-val">
                            {item.depthCm > 0 ? `+${item.depthCm.toFixed(1)}` : item.depthCm.toFixed(1)} cm
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                  <div className="si-map-foot">
                    <span className="si-map-pill">
                      {my ? 'စပါးကွက်တစ်ခုကို နှိပ်၍ ကြည့်ပါ' : 'Tap any real-style paddy parcel to inspect'}
                    </span>
                    <span className="si-map-coords si-mono">16.84°N · 95.62°E</span>
                  </div>
                </div>

                <div className="si-parcel-detail">
                  <div className="si-pd-top">
                    <div>
                      <strong className="si-pd-id">{parcel.label}</strong>
                      <p className="si-pd-meta">
                        {parcel.variety} · {parcel.areaHa}
                      </p>
                    </div>
                    <span className={`si-pd-chip is-${parcel.status}`}>
                      {parcel.status === 'irrigate'
                        ? my
                          ? 'ရေသွင်းရန်နီး'
                          : 'Irrigate soon'
                        : my
                          ? 'AWD ပုံမှန်'
                          : 'AWD Active'}
                    </span>
                  </div>

                  <div className="si-gauge-block">
                    <div className="si-gauge-row">
                      <span>{my ? 'AWD ရေပြွန်အနက်' : 'AWD Water Tube Depth'}</span>
                      <strong className="si-mono">
                        {parcel.depthCm > 0 ? `+${parcel.depthCm.toFixed(1)}` : parcel.depthCm.toFixed(1)} cm
                      </strong>
                    </div>
                    <div className="si-gauge-track" aria-hidden="true">
                      <div
                        className={`si-gauge-fill is-${parcel.status}`}
                        style={{ width: `${depthPercent(parcel.depthCm)}%` }}
                      />
                    </div>
                    <div className="si-gauge-scale si-mono">
                      <span>-15 cm limit</span>
                      <span>0 cm soil</span>
                      <span>+5 cm</span>
                    </div>
                  </div>

                  <div className="si-pd-tiles">
                    <div className="si-pd-tile">
                      <small>{my ? 'နောက်ထပ်လုပ်ဆောင်ချက်' : 'Next action (example)'}</small>
                      <strong>{my ? parcel.nextMy : parcel.nextEn}</strong>
                    </div>
                    <div className="si-pd-tile">
                      <small>{my ? 'မှတ်တမ်းအခြေအနေ' : 'Provenance'}</small>
                      <strong className="si-mono">{my ? 'နမူနာ · မတိုင်းတာရသေး' : 'Synthetic example'}</strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <ul className="si-pillars">
              {pillars.map(({ icon: Icon, title, body }) => (
                <li key={title} className="si-pillar">
                  <span className="si-pillar-icon" aria-hidden="true">
                    <Icon size={16} strokeWidth={1.9} />
                  </span>
                  <div>
                    <strong>{title}</strong>
                    <p>{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <footer className="si-footer">
          <span>AgriQill Field OS</span>
        </footer>
      </div>
    </main>
  );
};
