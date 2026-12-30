import { useCallback, useState, type FormEvent } from 'react';
import { getNationalAccounts } from '../../lib/api.ts';
import { useLang } from '../../lib/i18n.ts';
import { Facts, LoadState } from './AdminParts.tsx';
import { useLoaded } from './adminHooks.ts';
import { countText, reasonText } from './adminText.ts';

function startPeriod() {
  const now = new Date();
  const year = now.getFullYear() - (now.getMonth() < 3 ? 2 : 1);
  return `${year}-04/${year + 1}-03`;
}

export function NationalAccountsView() {
  const my = useLang() === 'my';
  const [period, setPeriod] = useState(startPeriod);
  const [draft, setDraft] = useState(period);
  const state = useLoaded(useCallback((signal: AbortSignal) => getNationalAccounts(period, signal), [period]));
  const view = state.data?.period === period ? state.data : null;
  const official = view?.official;

  function show(event: FormEvent) {
    event.preventDefault();
    setPeriod(draft.trim());
  }

  return (
    <section>
      <LoadState title={my ? 'တရားဝင် စာရင်းနှင့် လယ်ယာများ' : 'Official figures and farms'} state={state} />
      <form className="aq-admin-form" onSubmit={show}>
        <label>
          {my ? 'ကာလ (ဥပမာ 2025-04/2026-03)' : 'Period, for example 2025-04/2026-03'}
          <input
            className="ops-input"
            required
            pattern="\d{4}(-\d{2}/\d{4}-\d{2})?"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <button className="wb-button">{my ? 'ပြရန်' : 'Show period'}</button>
      </form>
      {view ? (
        <>
          <h3>{my ? 'တရားဝင် ကိန်းဂဏန်း' : 'Official figure'}</h3>
          {official ? (
            <>
              <Facts
                rows={[
                  [official.sector, `${countText(official.value)} ${official.unit}`],
                  [my ? 'ထုတ်ပြန်ရက်' : 'Published', official.published_on],
                  [my ? 'ထုတ်ဝေမှု' : 'Edition', official.edition],
                  [my ? 'ဈေးနှုန်းအခြေခံ' : 'Prices', official.price_basis],
                ]}
              />
              <a className="wb-button" href={official.source_url} target="_blank" rel="noreferrer">
                {my ? 'ရင်းမြစ် ဖွင့်ရန်' : 'Open source'}
              </a>
              <details>
                <summary>
                  {my ? 'ထုတ်ပြန်မှု အားလုံး' : 'All published versions'} · {view.vintages.length}
                </summary>
                <ul className="aq-admin-list">
                  {view.vintages.map((row) => (
                    <li key={row.published_on + row.edition}>
                      {row.published_on} · {row.edition} · {countText(row.value)} {row.unit}
                    </li>
                  ))}
                </ul>
              </details>
            </>
          ) : (
            <p>{reasonText(view.official_reason ?? '', my)}</p>
          )}
          <h3>{my ? 'စာရင်းသွင်းထားသော လယ်ယာများ၏ တန်ဖိုးထည့်မှု' : 'Value added by enrolled farms'}</h3>
          <p>
            {view.farms.value_mmk === null
              ? reasonText(view.farms.reason ?? '', my)
              : `${countText(view.farms.value_mmk)} MMK`}{' '}
            · {view.farms.complete_farms} / {view.farms.enrolled_farms} {my ? 'လယ်ယာ' : 'farms'}
          </p>
          <h3>{my ? 'နှိုင်းယှဉ်ချက်' : 'Comparison'}</h3>
          <p>{view.share_pct === null ? reasonText(view.share_reason ?? '', my) : `${view.share_pct}%`}</p>
          <p className="is-quiet">
            {my
              ? 'စာရင်းသွင်းထားသော လယ်ယာများသည် တစ်နိုင်ငံလုံးကို ကိုယ်စားမပြုပါ။ GDP ခန့်မှန်းချက် မပြပါ။'
              : 'Enrolled farms do not represent the country, so no GDP estimate is shown.'}
          </p>
        </>
      ) : null}
    </section>
  );
}
