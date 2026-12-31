import { useState } from 'react';
import type { BoundaryState } from '../../data/ops/types.ts';
import { reviewBoundary } from '../../lib/api.ts';
import { writeErrorText } from '../../lib/apiError.ts';
import { useLang } from '../../lib/i18n.ts';
import { areaNote } from './boundaryLabel.ts';

interface BoundaryReviewProps {
  farmId: string;
  parcelId: string;
  boundary: BoundaryState;
  reviewer: string;
  readOnly: boolean;
}

export function BoundaryReview({ farmId, parcelId, boundary, reviewer, readOnly }: BoundaryReviewProps) {
  const my = useLang() === 'my';
  const [saved, setSaved] = useState<BoundaryState | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = saved ?? boundary;

  const save = async () => {
    if (!state.boundary_sha256) return;
    setBusy(true);
    setError(null);
    try {
      setSaved(await reviewBoundary(farmId, parcelId, state.boundary_sha256, reviewer.trim()));
    } catch (err) {
      setError(writeErrorText(err, my ? 'မသိမ်းနိုင်ပါ' : 'Not saved'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 text-[12px] leading-relaxed text-(--ops-ink-2)">
      <p>{areaNote(state, my)}</p>
      {state.reviewed_by && (
        <p>
          {state.reviewed_by} · {state.reviewed_at?.slice(0, 10)}
        </p>
      )}
      {state.state === 'not_reviewed' && !readOnly && (
        <details>
          <summary className="min-h-11 cursor-pointer py-3 font-semibold">{my ? 'နယ်နိမိတ် စစ်ဆေးရန်' : 'Review this outline'}</summary>
          <label className="flex min-h-11 items-start gap-2 py-2">
            <input type="checkbox" className="mt-1 accent-(--ops-green)" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            {my ? 'ဤပုံစံကို လယ်ကွက်၏ အနားသတ်များနှင့် တိုက်ဆိုင်စစ်ဆေးပြီးပါပြီ။' : 'I compared this outline with the edges of the field.'}
          </label>
          <button type="button" className="ops-btn min-h-11 w-full" disabled={!checked || busy || !reviewer.trim()} onClick={() => void save()}>
            {busy ? (my ? 'သိမ်းနေသည်' : 'Saving') : my ? 'စစ်ဆေးပြီးအဖြစ် မှတ်ပါ' : 'Mark outline reviewed'}
          </button>
          {!reviewer.trim() && <p>{my ? 'အောက်တွင် သင့်အမည် ထည့်ပါ။' : 'Add your name below first.'}</p>}
        </details>
      )}
      {error && (
        <p className="text-(--ops-red)" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
