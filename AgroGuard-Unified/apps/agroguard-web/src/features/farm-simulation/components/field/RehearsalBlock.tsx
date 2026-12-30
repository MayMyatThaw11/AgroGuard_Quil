import React from 'react';
import { CircleCheck, FlaskConical, TriangleAlert } from 'lucide-react';
import type { Proposal } from '../../data/ops/types.ts';
import { localeOf, useLang, useT } from '../../lib/i18n.ts';
import { rehearsalCards, rehearsalLines, type LineTone } from '../../lib/rehearsal.ts';

const NUMERIC_MONTH: ReadonlySet<string> = new Set(['my', 'km']);

const CARD_IDS: ReadonlySet<string> = new Set(['hold', 'act', 'dry']);

const TONE: Record<LineTone, string> = {
  ok: 'text-(--ops-green-deep)',
  act: 'text-(--ops-red)',
  note: 'text-(--ops-ink-3)',
};

export const RehearsalBlock: React.FC<{ proposal: Proposal }> = ({ proposal }) => {
  const t = useT();
  const lang = useLang();
  if (!proposal.rehearsal) return null;
  const formatDate = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString(localeOf(lang), { day: 'numeric', month: NUMERIC_MONTH.has(lang) ? 'numeric' : 'short', timeZone: 'UTC' });
  const my = lang === 'my';
  const rehearsal = proposal.rehearsal;
  const cards = rehearsalCards(rehearsal, my, formatDate);
  const lines = rehearsalLines(rehearsal, proposal.season, proposal.outcome, t, formatDate).filter((line) => !CARD_IDS.has(line.id));
  return (
    <section className="mt-2 rounded-md border border-(--ops-line) p-2" aria-label={t('reh.title')}>
      <p className="flex items-center gap-1 text-[11px] font-semibold text-(--ops-ink-2)">
        <FlaskConical className="w-3.5 h-3.5" aria-hidden /> {t('reh.title')}
      </p>
      <p className="mt-0.5 text-[11px] text-(--ops-ink-3)">
        {my
          ? `ရေမျက်နှာပြင် ${rehearsal.floor_cm} cm အနိမ့်ဆုံးမျဉ်း သို့မဟုတ် အောက်ရောက်မည့် ရက်များ`
          : `Forecast days at or below the ${rehearsal.floor_cm} cm floor`}
      </p>
      <ul className="mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(104px,1fr))] gap-2">
        {cards.map((card) => {
          const Icon = card.tone === 'ok' ? CircleCheck : TriangleAlert;
          return (
            <li key={card.id} className="ops-stat">
              <p className="text-[11px] font-semibold text-(--ops-ink-2)">{card.title}</p>
              <p className={`mt-1 flex items-center gap-1 text-[13px] font-bold ${TONE[card.tone]}`}>
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden />
                {my ? `${card.of} ရက်တွင် ${card.days} ရက်` : `${card.days} of ${card.of} days`}
              </p>
              <p className="mt-0.5 text-[11px] text-(--ops-ink-3)">{card.note}</p>
            </li>
          );
        })}
      </ul>
      <ul className="mt-1.5 space-y-0.5">
        {lines.map((line) => (
          <li key={line.id} className={`text-[11px] ${TONE[line.tone]}`}>
            {line.text}
          </li>
        ))}
      </ul>
    </section>
  );
};
