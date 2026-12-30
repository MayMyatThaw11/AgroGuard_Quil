import type { ReactNode } from 'react';
import { useLang } from '../../lib/i18n.ts';
import { adminProblem } from './adminText.ts';
import type { Loaded } from './adminHooks.ts';

export function Facts({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="aq-admin-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function LoadState<T>({ title, state, action }: { title: string; state: Loaded<T>; action?: ReactNode }) {
  const my = useLang() === 'my';
  return (
    <>
      <div className="aq-admin-head">
        <h2>{title}</h2>
        <div className="flex flex-wrap gap-2">
          {action}
          <button type="button" className="wb-button" onClick={state.reload} disabled={state.loading}>
            {my ? 'ပြန်ဖွင့်ရန်' : 'Refresh'}
          </button>
        </div>
      </div>
      {state.loading && !state.data ? <p role="status">{my ? 'ဖွင့်နေသည်…' : 'Loading…'}</p> : null}
      {state.error ? (
        <p role="alert">
          {adminProblem(state.error, my)}{' '}
          {state.data ? (my ? 'ယခင်ရလဒ်ကို ပြထားသည်။' : 'The earlier result is still shown.') : null}
        </p>
      ) : null}
    </>
  );
}
