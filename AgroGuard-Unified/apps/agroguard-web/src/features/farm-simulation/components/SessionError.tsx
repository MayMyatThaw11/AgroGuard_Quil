import React from 'react';
import { useLang } from '../lib/i18n.ts';

export const SessionError: React.FC<{ message: string; onRetry: () => void }> = ({ message, onRetry }) => {
  const my = useLang() === 'my';
  return (
    <main className="min-h-screen bg-(--ops-haze) text-(--ops-ink) px-4 py-8 max-w-xl mx-auto">
      <header className="mb-4">
        <h1 className="text-[18px] font-bold">Farm Simulation</h1>
        <p className="text-[12px] text-(--ops-ink-3)">
          {my ? 'အကောင့်ကို အတည်မပြုနိုင်ပါ။' : 'The farm service could not confirm who you are.'}
        </p>
      </header>
      <section className="ops-task">
        <p className="mb-3 text-[13px] text-(--ops-red)" role="alert">
          {my ? 'အင်တာနက်ချိတ်ဆက်မှုကို စစ်ဆေးပြီး ထပ်စမ်းပါ။' : message}
        </p>
        <button type="button" className="ops-btn is-primary w-full justify-center py-3" onClick={onRetry}>
          {my ? 'ထပ်စမ်းပါ' : 'Retry'}
        </button>
      </section>
    </main>
  );
};
