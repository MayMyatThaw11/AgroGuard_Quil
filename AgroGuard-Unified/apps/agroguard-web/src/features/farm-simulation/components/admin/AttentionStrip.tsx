import { useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { useLang } from '../../lib/i18n.ts';
import { DeltaScene } from '../yangon/DeltaScene.tsx';
import { headline, stillClosed } from './attention.ts';
import { useAttention } from './useAttention.ts';
import { useYangon } from '../yangon/useYangon.ts';
import './admin.css';

const CLOSED = 'agriquill.attention.closed';

export function AttentionStrip({ onOpen }: { onOpen: () => void }) {
  const my = useLang() === 'my';
  const { rows, failed, ready } = useAttention(my, false);
  const yangon = useYangon(my);
  const [closed, setClosed] = useState<string[] | null>(() => JSON.parse(sessionStorage.getItem(CLOSED) ?? 'null') as string[] | null);
  const ids = [...rows.map((row) => row.id), ...failed.map((name) => `failed:${name}`)];
  if (closed && (!ready || stillClosed(closed, ids))) return null;

  const close = async (card: HTMLElement) => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    await card.animate({ opacity: [1, 0] }, { duration: still ? 0 : 160, easing: 'ease-out', fill: 'forwards' }).finished;
    sessionStorage.setItem(CLOSED, JSON.stringify(ids));
    setClosed(ids);
  };

  return (
    <section className="aq-it-strip aq-sky-host" data-count={ready ? rows.length : undefined} aria-label={my ? 'IT အတွက် ယခု အခြေအနေ' : 'What needs IT now'}>
      <DeltaScene now={yangon} alert={ids.length > 0} />
      <small title={yangon.source}>{yangon.label}</small>
      <p role="status">{ready ? headline(rows.length, failed, my) : my ? 'စစ်ဆေးနေသည်…' : 'Checking…'}</p>
      <button type="button" className="aq-it-open" onClick={onOpen}>
        {my ? 'IT လုပ်ငန်းခွင် ဖွင့်ရန်' : 'Open IT desk'}
        <ArrowRight size={16} aria-hidden="true" />
      </button>
      {ready ? (
        <button type="button" className="aq-it-close" aria-label={my ? 'ဤအကြောင်းကြားချက် ပိတ်ရန်' : 'Close this notice'} onClick={(event) => void close(event.currentTarget.parentElement as HTMLElement)}>
          <X size={16} aria-hidden="true" />
        </button>
      ) : null}
    </section>
  );
}
