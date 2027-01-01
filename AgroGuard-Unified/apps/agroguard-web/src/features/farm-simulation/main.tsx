import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { useLang } from './lib/i18n.ts';
import { accessCode, getAuthMe } from './lib/api.ts';
import { ApiError } from './lib/apiError.ts';
import { FIELD_ACCESS_MS, fieldVerifiedAt, endSession } from './lib/session.ts';
import { SignOutButton } from './components/SignOutButton.tsx';
import { ChunkBoundary } from './components/ChunkBoundary.tsx';
import { clearDrafts, draftStorage, keepDraftsFor } from './lib/comparisonDraft.ts';
import { SessionError } from './components/SessionError.tsx';
import { SignIn } from './components/SignIn.tsx';
import { bootPaddySettings } from './lib/paddySettingsBoot.ts';
import { checkSession } from './lib/sessionGate.ts';
import './index.css';

bootPaddySettings();
if (!accessCode()) clearDrafts(draftStorage());

const App = lazy(() => import('./App').then((m) => ({ default: m.App })));
const FieldApp = lazy(() => import('./components/field/FieldApp.tsx').then((m) => ({ default: m.FieldApp })));
const StoryApp = lazy(() => import('./components/story/StoryApp.tsx').then((m) => ({ default: m.StoryApp })));
const Procurement = lazy(() => import('./components/Procurement.tsx'));
const Selling = lazy(() => import('./components/Selling.tsx'));

const params = new URLSearchParams(window.location.search);
const fieldFarm = params.has('field') ? params.get('farm') || 'farm_ayeyarwady_demo' : null;

const Root: React.FC = () => {
  const [session, setSession] = useState<Awaited<ReturnType<typeof checkSession>> | undefined>(undefined);
  const my = useLang() === 'my';
  const checking = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    checking.current?.abort();
    const attempt = new AbortController();
    checking.current = attempt;
    setSession(undefined);
    void checkSession(attempt.signal).then((value) => {
      if (attempt.signal.aborted) return;
      if (value && 'account' in value && value.account) keepDraftsFor(draftStorage(), value.account);
      setSession(value);
    });
  }, []);

  useEffect(() => {
    refresh();
    return () => checking.current?.abort();
  }, [refresh]);
  useEffect(() => {
    if (
      import.meta.env.PROD &&
      session &&
      'workspace' in session &&
      session.workspace === 'farmer' &&
      'serviceWorker' in navigator
    ) {
      void navigator.serviceWorker.register('/farmsim/sw.js', { scope: '/farmsim/' }).catch(() => {
        console.warn('Offline reopening unavailable');
      });
    }
  }, [session]);
  useEffect(() => {
    if (!session || !('workspace' in session) || session.workspace !== 'farmer') return;
    const expires = () => FIELD_ACCESS_MS - (Date.now() - fieldVerifiedAt());
    const checkAge = () => {
      const remaining = expires();
      if (remaining <= 0 || remaining > FIELD_ACCESS_MS) refresh();
    };
    const timer = window.setTimeout(refresh, Math.max(0, expires()));
    window.addEventListener('pageshow', checkAge);
    document.addEventListener('visibilitychange', checkAge);
    let alive = true;
    let verifying: AbortController | null = null;
    const reconnect = async () => {
      if (!navigator.onLine) return;
      verifying?.abort();
      const attempt = new AbortController();
      verifying = attempt;
      try {
        const me = await getAuthMe(undefined, attempt.signal);
        if (
          !alive ||
          attempt.signal.aborted ||
          (session.account === me.account &&
            session.assignment_revision === me.assignment_revision &&
            session.workspace === me.workspace &&
            me.farms?.length === 1 &&
            me.farms[0] === session.farms?.[0])
        )
          return;
      } catch (err) {
        if (!alive || attempt.signal.aborted || !(err instanceof ApiError) || ![401, 403].includes(err.status)) return;
      }
      endSession();
      setSession(null);
    };
    window.addEventListener('online', reconnect);
    return () => {
      alive = false;
      verifying?.abort();
      window.removeEventListener('online', reconnect);
      window.clearTimeout(timer);
      window.removeEventListener('pageshow', checkAge);
      document.removeEventListener('visibilitychange', checkAge);
    };
  }, [session, refresh]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (!event.key || ['agriquill.reporter', 'agriquill.accessCode', 'agroguard_token'].includes(event.key))
        window.location.reload();
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);

  if (session === undefined) return <Loading />;
  if (session === null) return <SignIn onSignedIn={refresh} />;
  if ('error' in session) return <SessionError message={session.error} onRetry={refresh} />;
  if (!('open' in session)) {
    if (session.workspace === 'farmer' && session.farms?.length === 1 && session.farms[0]) {
      return <FieldApp key={session.farms[0]} farmId={session.farms[0]} restricted />;
    }
    if (session.workspace === 'buyer') return <Procurement />;
    if (session.workspace === 'seller') return <Selling />;
    if (session.workspace !== 'it' && session.workspace !== 'training') {
      const noFarm = !session.offlineExpired && session.roles.includes('manager') && !session.farms?.length;
      return (
        <main className="p-6 max-w-xl mx-auto text-(--ops-ink)">
          <h1 className="mb-3 text-xl font-bold">
            {session.offlineExpired
              ? my ? 'အင်တာနက် ပြန်ချိတ်ပါ' : 'Reconnect to your farm'
              : noFarm
                ? my ? 'သင့်အကောင့်တွင် လယ်ယာ မရှိသေးပါ' : 'Your account has no farm yet'
                : my ? 'လယ်ယာ ချိတ်ဆက်မှု' : 'Check farm access'}
          </h1>
          <p role="alert">
            {session.offlineExpired
              ? my
                ? 'အော့ဖ်လိုင်း အသုံးပြုချိန် ကုန်သွားပါပြီ။ ဖုန်းတွင် သိမ်းထားသော မှတ်တမ်းများကို ပို့ရန် အင်တာနက်ချိတ်ပြီး ထပ်စမ်းပါ။'
                : 'Offline access expired. Reconnect and retry to send records saved on this device.'
              : noFarm
              ? my
                ? 'တာဝန်ခံအကောင့်ကို လယ်ယာတစ်ခုနှင့် ချိတ်ရပါမည်။ IT ကို ချိတ်ပေးရန် ပြောပြီး “ထပ်စမ်းပါ” ကို နှိပ်ပါ။'
                : 'A farm manager works on one farm. Ask IT to link your account to it, then press Retry.'
              : my
              ? 'လယ်ယာ ချိတ်ဆက်မှုကို အတည်မပြုနိုင်ပါ။ အင်တာနက်ချိတ်ပြီး ထပ်စမ်းပါ။'
              : 'We could not confirm your assignment. Reconnect and retry, or ask your farm administrator to check access.'}
          </p>
          <code className="block my-4 text-sm text-(--ops-ink-3)">{session.offlineExpired ? 'FARM-OFFLINE' : 'FARM-ACCESS'}</code>
          <button type="button" className="ops-btn is-primary mr-2" onClick={refresh}>
            {my ? 'ထပ်စမ်းပါ' : 'Retry'}
          </button>
          <SignOutButton className="ops-btn" />
        </main>
      );
    }
  }
  if (fieldFarm) return <FieldApp farmId={fieldFarm} />;
  if (params.has('story')) return <StoryApp />;
  return <App />;
};

function OpenFailed() {
  const my = useLang() === 'my';
  return (
    <main className="p-6 max-w-xl mx-auto text-(--ops-ink)">
      <h1 className="mb-3 text-xl font-bold">{my ? 'လုပ်ငန်းခွင်ကို မဖွင့်နိုင်ပါ' : 'Your workspace could not open'}</h1>
      <p className="mb-4" role="alert">
        {my
          ? 'အင်တာနက်ချိတ်ပြီး ထပ်စမ်းပါ။ ဤဖုန်းတွင် သိမ်းထားသော မှတ်တမ်းများ မပျက်ပါ။'
          : 'Check your connection and try again. Records saved on this device are still here.'}
      </p>
      <button type="button" className="ops-btn is-primary mr-2" onClick={() => window.location.reload()}>
        {my ? 'ထပ်စမ်းပါ' : 'Try again'}
      </button>
      <SignOutButton className="ops-btn" />
    </main>
  );
}

function Loading() {
  const my = useLang() === 'my';
  return (
    <main className="p-6" role="status" aria-busy="true">
      {my ? 'ဖွင့်နေပါသည်…' : 'Opening your workspace…'}
    </main>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ChunkBoundary fallback={<OpenFailed />}>
      <Suspense fallback={<Loading />}>
        <Root />
      </Suspense>
    </ChunkBoundary>
  </React.StrictMode>
);
