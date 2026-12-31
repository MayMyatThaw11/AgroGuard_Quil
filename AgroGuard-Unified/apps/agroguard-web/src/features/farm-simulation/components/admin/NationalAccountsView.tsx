import { useCallback, useState, type FormEvent } from 'react';
import { getNationalAccounts, importOfficialRelease, recordFarmReturn } from '../../lib/api.ts';
import { useLang } from '../../lib/i18n.ts';
import { Facts, FarmSelect, LoadState } from './AdminParts.tsx';
import { useAction, useLoaded } from './adminHooks.ts';
import { countText, reasonText } from './adminText.ts';

const BASES = ['current', 'constant'] as const;
const UNITS = ['million MMK', 'billion MMK', 'MMK'] as const;
const NO_RELEASE = { sector: '', series: '', value: '', unit: 'million MMK', edition: '', published_on: '', source_url: '' };
const NO_RETURN = { farm_id: '', output: '', inputs: '', source: '' };
type FormProps = { period: string; basis: string; onSaved: () => void };

function startPeriod() {
  const now = new Date();
  const year = now.getFullYear() - (now.getMonth() < 3 ? 2 : 1);
  return `${year}-04/${year + 1}-03`;
}

function ReleaseForm({ period, basis, onSaved }: FormProps) {
  const my = useLang() === 'my';
  const { busy, message, run } = useAction(my);
  const [row, setRow] = useState(NO_RELEASE);
  const text: [key: 'sector' | 'series' | 'edition' | 'source_url', label: string][] = [
    ['sector', my ? 'မည်သည့် လုပ်ငန်းကဏ္ဍ' : 'Which activity it covers'],
    ['series', my ? 'ဇယား သို့မဟုတ် စာရင်းအမည်' : 'Name of the table or series'],
    ['edition', my ? 'ထုတ်ဝေမှု အမည်' : 'Edition name'],
    ['source_url', my ? 'ရင်းမြစ် လင့်ခ် (https://)' : 'Link to the source (https://)'],
  ];

  function save(event: FormEvent) {
    event.preventDefault();
    void run(
      () => importOfficialRelease({ ...row, period, price_basis: basis, value: Number(row.value) }),
      my ? 'တရားဝင်ကိန်းဂဏန်း သိမ်းပြီးပါပြီ' : 'Official figure saved',
      onSaved
    );
  }

  return (
    <form onSubmit={save}>
      <p>
        {my ? 'ထုတ်ပြန်ထားသည့်အတိုင်း ကူးထည့်ပါ။ ပြန်မတွက်ပါနှင့်။' : 'Copy the figure exactly as it was published. Do not recalculate it.'} {period} · {reasonText(basis, my)}
      </p>
      <div className="aq-admin-form">
        {text.map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              className="ops-input"
              required
              {...(key === 'source_url' ? { type: 'url', pattern: 'https://.*', maxLength: 500 } : { type: 'text', maxLength: 120 })}
              value={row[key]}
              onChange={(e) => setRow({ ...row, [key]: e.target.value })}
            />
          </label>
        ))}
        <label>
          {my ? 'ပမာဏ' : 'Figure'}
          <input className="ops-input" type="number" min="0.000001" step="any" required value={row.value} onChange={(e) => setRow({ ...row, value: e.target.value })} />
        </label>
        <label>
          {my ? 'ယူနစ်' : 'Unit'}
          <select className="ops-input" value={row.unit} onChange={(e) => setRow({ ...row, unit: e.target.value })}>
            {UNITS.map((unit) => (
              <option key={unit}>{unit}</option>
            ))}
          </select>
        </label>
        <label>
          {my ? 'ထုတ်ပြန်သည့် ရက်' : 'Date published'}
          <input className="ops-input" type="date" required value={row.published_on} onChange={(e) => setRow({ ...row, published_on: e.target.value })} />
        </label>
        <button className="wb-button" disabled={busy}>
          {my ? 'တရားဝင်ကိန်းဂဏန်း သိမ်းရန်' : 'Save official figure'}
        </button>
      </div>
      {message ? <p role="status">{message}</p> : null}
    </form>
  );
}

function ReturnForm({ period, basis, onSaved }: FormProps) {
  const my = useLang() === 'my';
  const { busy, message, run } = useAction(my);
  const [row, setRow] = useState(NO_RETURN);
  const amount = (value: string) => (value === '' ? null : Number(value));

  function save(event: FormEvent) {
    event.preventDefault();
    void run(
      () =>
        recordFarmReturn({
          farm_id: row.farm_id,
          period,
          price_basis: basis,
          output_mmk: amount(row.output),
          intermediate_mmk: amount(row.inputs),
          source: row.source.trim(),
        }),
      `${my ? 'လယ်ယာစာရင်း သိမ်းပြီးပါပြီ' : 'Farm accounts saved'}: ${row.farm_id}`,
      () => {
        setRow(NO_RETURN);
        onSaved();
      }
    );
  }

  return (
    <form onSubmit={save}>
      <p>
        {my
          ? 'လယ်ယာ၏ စာရင်းစာအုပ်မှ ကူးထည့်ပါ။ မသိသော ပမာဏကို ချန်ထားပါ၊ သုည မရေးပါနှင့်။ ဝယ်ပြီး ပြန်ရောင်းသော သီးနှံကို မထည့်ပါနှင့်။'
          : 'Copy these from the farm account book. Leave an amount empty if it is not known, do not write 0. Do not add crops the farm only resold.'}{' '}
        {period} · {reasonText(basis, my)}
      </p>
      <div className="aq-admin-form">
        <FarmSelect value={row.farm_id} onChange={(farm_id) => setRow({ ...row, farm_id })} />
        <label>
          {my ? 'ထွက်ကုန်တန်ဖိုး (ကျပ်)' : 'Value of what it produced (MMK)'}
          <input className="ops-input" type="number" min="0" step="any" value={row.output} onChange={(e) => setRow({ ...row, output: e.target.value })} />
        </label>
        <label>
          {my ? 'မျိုးစေ့၊ မြေသြဇာ၊ လောင်စာ စသည့် ကုန်ကျစရိတ် (ကျပ်)' : 'Seed, fertiliser, fuel and services used (MMK)'}
          <input className="ops-input" type="number" min="0" step="any" value={row.inputs} onChange={(e) => setRow({ ...row, inputs: e.target.value })} />
        </label>
        <label>
          {my ? 'မည်သည့် စာရင်းမှ ယူသနည်း' : 'Which record it comes from'}
          <input className="ops-input" required maxLength={200} value={row.source} onChange={(e) => setRow({ ...row, source: e.target.value })} />
        </label>
        <button className="wb-button" disabled={busy || !row.farm_id || !row.source.trim()}>
          {my ? 'လယ်ယာစာရင်း သိမ်းရန်' : 'Save farm accounts'}
        </button>
      </div>
      {message ? <p role="status">{message}</p> : null}
    </form>
  );
}

export function NationalAccountsView() {
  const my = useLang() === 'my';
  const [query, setQuery] = useState({ period: startPeriod(), basis: 'current', series: '' });
  const [draft, setDraft] = useState(query);
  const [adding, setAdding] = useState({ release: false, farm: false });
  const { period, basis, series } = query;
  const state = useLoaded(
    useCallback(
      (signal: AbortSignal) => getNationalAccounts({ period, price_basis: basis, ...(series ? { series } : {}) }, signal),
      [period, basis, series]
    )
  );
  const view = state.data?.period === period ? state.data : null;
  const official = view?.official;
  const choices = view?.official_reason === 'choose_a_series' ? [...new Set(view.vintages.map((row) => row.series))] : [];

  function show(event: FormEvent) {
    event.preventDefault();
    setQuery({ ...draft, period: draft.period.trim(), series: '' });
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
            value={draft.period}
            onChange={(e) => setDraft({ ...draft, period: e.target.value })}
          />
        </label>
        <label>
          {my ? 'ဈေးနှုန်းအခြေခံ' : 'Prices'}
          <select className="ops-input" value={draft.basis} onChange={(e) => setDraft({ ...draft, basis: e.target.value })}>
            {BASES.map((one) => (
              <option key={one} value={one}>
                {reasonText(one, my)}
              </option>
            ))}
          </select>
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
                  [my ? 'ဈေးနှုန်းအခြေခံ' : 'Prices', reasonText(official.price_basis, my)],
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
          {choices.length ? (
            <div className="flex flex-wrap gap-2">
              {choices.map((name) => (
                <button key={name} type="button" className="wb-button" onClick={() => setQuery({ ...query, series: name })}>
                  {name}
                </button>
              ))}
            </div>
          ) : null}
          <details onToggle={(e) => setAdding({ ...adding, release: e.currentTarget.open })}>
            <summary>{my ? 'ထုတ်ပြန်ပြီး ကိန်းဂဏန်း ထည့်ရန်' : 'Add a published figure'}</summary>
            {adding.release ? <ReleaseForm period={period} basis={basis} onSaved={state.reload} /> : null}
          </details>
          <h3>{my ? 'စာရင်းသွင်းထားသော လယ်ယာများ၏ တန်ဖိုးထည့်မှု' : 'Value added by enrolled farms'}</h3>
          <p>
            {view.farms.value_mmk === null
              ? reasonText(view.farms.reason ?? '', my)
              : `${countText(view.farms.value_mmk)} MMK`}{' '}
            ·{' '}
            {my
              ? `လယ်ယာ ${view.farms.enrolled_farms} ခုတွင် ${view.farms.complete_farms} ခု စာရင်းပြည့်စုံသည်`
              : `${view.farms.complete_farms} of ${view.farms.enrolled_farms} farms have complete accounts`}
          </p>
          <p className="is-quiet">
            {my
              ? 'ထွက်ကုန်တန်ဖိုးမှ အသုံးပြုသော ပစ္စည်းနှင့် ဝန်ဆောင်မှု ကုန်ကျစရိတ် နုတ်ထားသည်။ အမြတ် မဟုတ်ပါ။'
              : 'What the farms produced, less the goods and services they used up. It is not profit.'}
          </p>
          {view.farms.excluded.length ? (
            <details>
              <summary>
                {my ? 'မထည့်တွက်ရသေးသော လယ်ယာများ' : 'Farms not counted'} · {view.farms.excluded.length}
              </summary>
              <ul className="aq-admin-list">
                {view.farms.excluded.map((row) => (
                  <li key={row.farm_id}>
                    <strong>{row.farm_id}</strong> · {reasonText(row.reason, my)}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <details onToggle={(e) => setAdding({ ...adding, farm: e.currentTarget.open })}>
            <summary>{my ? 'လယ်ယာတစ်ခု၏ စာရင်း ထည့်ရန်' : 'Add one farm’s accounts'}</summary>
            {adding.farm ? <ReturnForm period={period} basis={basis} onSaved={state.reload} /> : null}
          </details>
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
