import React, { useEffect, useRef, useState } from 'react';
import { Activity, CircleAlert, Database, FileCheck2, RefreshCw, X } from 'lucide-react';
import { backendHealthy } from '../lib/api';
import type { ContractReport } from '../lib/useContractLint';
import { useLang } from '../lib/i18n';
import './statusBar.css';

interface StatusBarProps {
  mode?: 'authorized' | 'example';
  lastCheck?: string;
  scenarioLabel: string;
  report: ContractReport;
  onOpenOutputDrawer: () => void;
  drawerOpen: boolean;
}

export function StatusBar({ scenarioLabel, report, onOpenOutputDrawer, drawerOpen, mode, lastCheck }: StatusBarProps) {
  const my = useLang() === 'my';
  const t = (en: string, burmese: string) => my ? burmese : en;
  const label = mode === 'example' ? t('Example', 'နမူနာ') :
    mode === 'authorized' ? t('Farm account', 'လယ်ယာအကောင့်') : t('Workspace','လုပ်ငန်းခွင်');
  const checked = lastCheck && Number.isFinite(Date.parse(lastCheck)) ?
    new Date(lastCheck).toLocaleString(my ? 'my' : 'en-GB', {
      timeZone:'Asia/Yangon', dateStyle:'medium', timeStyle:'short',
    }) + ' MMT' : t('No field check', 'လယ်ကွက် မစစ်ရသေးပါ');
  const diagnostic = my ? ({
    pending:'စစ်ဆေးနေသည်', offline:'မစစ်ရသေးပါ', valid:'ပြဿနာမရှိပါ',
    error:report.errors ? 'အမှား ' + report.errors : 'မမှန်ပါ', warning:'သတိပေးချက် ' + report.warnings,
  } as Record<string,string>)[report.tone] : report.label;
  const close = useRef<HTMLButtonElement>(null);
  const [health, setHealth] = useState<'checking' | 'online' | 'offline'>('checking');
  const [open, setOpen] = useState(false);
  const sources = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    let pending = false;
    async function check() {
      if (pending || document.hidden) return;
      pending = true;
      const ok = await backendHealthy();
      if (alive) setHealth(ok ? 'online' : 'offline');
      pending = false;
    }
    void check();
    const timer = window.setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    close.current?.focus();
    const outside = (e: Event) => {
      if (!sources.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const Icon = report.status === 'checking' ? RefreshCw : report.tone === 'valid' ? FileCheck2 : CircleAlert;
  return (
    <footer className="aq-status aq-footer" aria-label={t('Workspace Status Bar','လုပ်ငန်းခွင် အခြေအနေ')}>
      <strong>{label}</strong>
      <span className="aq-health" data-tone={health === 'online' ? 'valid' : health} role="status">
        <Activity size={16} />
        <span>API {my ? { online:'ချိတ်ဆက်ပြီး', offline:'လိုင်းမရှိ', checking:'စစ်ဆေးနေသည်' }[health] : health}</span>
      </span>
      <span className="aq-last-check">{lastCheck && t('Field checked · ', 'လယ်ကွက်စစ်ချိန် · ')}{checked}</span>
      <button type="button" data-tone={report.tone} onClick={onOpenOutputDrawer}
        aria-expanded={drawerOpen} aria-label={t('Scenario diagnostics', 'မူကြမ်းစစ်ဆေးချက်') + ' · ' + diagnostic}
        title={diagnostic + ' (Ctrl + J)'}>
        <Icon size={16} />
        <span className="aq-wide">{t('Draft', 'မူကြမ်း')}</span>
        <span className="aq-footer-detail">{diagnostic}</span>
      </button>
      <div ref={sources}>
        <button ref={trigger} type="button" aria-expanded={open} aria-label={t('Data sources','အချက်အလက်ရင်းမြစ်များ')}
          onClick={() => setOpen(!open)}>
          <Database size={15} /><span className="aq-footer-detail">{t('Sources','ရင်းမြစ်များ')}</span>
        </button>
        {open && (
          <section className="aq-sources" aria-label={t('Data sources','အချက်အလက်ရင်းမြစ်များ')}>
            <button ref={close} aria-label={t('Close sources','ပိတ်ပါ')} onClick={() => { setOpen(false); trigger.current?.focus(); }}><X size={16} /></button>
            <h2>{t('Data sources','အချက်အလက်ရင်းမြစ်များ')}</h2>
            <p>{label} · {checked}</p>
            <p>{t('The farm service is checked every 30 seconds while visible. Providers can be unavailable separately.',
              'ဤစာမျက်နှာကို ကြည့်နေစဉ် စက္ကန့် ၃၀ တိုင်း လယ်ယာဝန်ဆောင်မှုကို စစ်သည်။ အခြားရင်းမြစ်များ မရရှိနိုင်ပါ။')}</p>
            <p>{scenarioLabel.replaceAll('_', ' ')} · {diagnostic}</p>
            <p>{t('Checks cover the draft only. They cannot certify a farm.', 'မူကြမ်းကိုသာ စစ်သည်။ လယ်ယာ အသိအမှတ်ပြုချက် မဟုတ်ပါ။')}</p>
            <p>{t('Replay and example fields use illustrative data. Refer to field labels for readings and forecasts.',
              'သရုပ်ပြနှင့် နမူနာလယ်ကွက်များတွင် နမူနာဒေတာ သုံးသည်။ တိုင်းတာချက်နှင့် ခန့်မှန်းချက်အတွက် လယ်ကွက်ရှိ အညွှန်းကို ကြည့်ပါ။')}</p>
          </section>
        )}
      </div>
    </footer>
  );
}
