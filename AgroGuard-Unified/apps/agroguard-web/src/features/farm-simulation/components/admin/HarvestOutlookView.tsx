import { useState, type FormEvent } from 'react';
import { getHarvestOutlooks, issueHarvestOutlook, type OutlookFigures } from '../../lib/api.ts';
import { useLang } from '../../lib/i18n.ts';
import { Facts, LoadState } from './AdminParts.tsx';
import { useAction, useLoaded } from './adminHooks.ts';
import { tonnesText, timeText } from './adminText.ts';

const EMPTY = { farm_id: '', parcel: '', area_ha: '', yield_t_ha: '' };
type Row = typeof EMPTY;

function Figures({ value }: { value: OutlookFigures }) {
  const my = useLang() === 'my';
  return (
    <Facts
      rows={[
        [my ? 'ရိတ်သိမ်းပြီး' : 'Already harvested', tonnesText(value.observed_t, my)],
        [my ? 'စီစဉ်ထား' : 'Still planned', tonnesText(value.planned_t, my)],
        [my ? 'စုစုပေါင်း မျှော်မှန်း' : 'Expected total', tonnesText(value.expected_t, my)],
        [my ? 'အခြောက်ခံနိုင်စွမ်း' : 'Capacity', tonnesText(value.capacity_t, my)],
        [my ? 'လိုအပ်နိုင်သည့် ပမာဏ' : 'Possible gap', tonnesText(value.gap_t, my)],
      ]}
    />
  );
}

function PlanForm({ onSaved }: { onSaved: () => void }) {
  const my = useLang() === 'my';
  const { busy, message, run } = useAction(my);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [capacity, setCapacity] = useState('');
  const [source, setSource] = useState('');
  const [rows, setRows] = useState<Row[]>([EMPTY]);
  const fields: [keyof Row, string][] = [
    ['farm_id', my ? 'လယ်ယာအမှတ်' : 'Farm ID'],
    ['parcel', my ? 'အကွက်' : 'Parcel'],
    ['area_ha', my ? 'ဧရိယာ (ဟက်တာ)' : 'Area (ha)'],
    ['yield_t_ha', my ? 'စီစဉ်ထားသော အထွက် (တန်/ဟက်တာ)' : 'Planned yield (t/ha)'],
  ];

  function save(event: FormEvent) {
    event.preventDefault();
    const plans = rows.map((row) => ({
      farm_id: row.farm_id.trim(),
      parcel: row.parcel.trim(),
      area_ha: Number(row.area_ha),
      yield_t_ha: Number(row.yield_t_ha),
    }));
    void run(
      () =>
        issueHarvestOutlook({
          window_from: from,
          window_to: to,
          capacity_t: capacity === '' ? null : Number(capacity),
          capacity_source: source.trim() || null,
          plans,
        }),
      my ? 'သိမ်းပြီးပါပြီ' : 'Outlook saved',
      onSaved
    );
  }

  return (
    <details>
      <summary>{my ? 'အစီအစဉ်အသစ် ထည့်ရန်' : 'Add a new outlook'}</summary>
      <form onSubmit={save}>
        <div className="aq-admin-form">
          <label>
            {my ? 'ရိတ်သိမ်းချိန် အစ' : 'Harvest starts'}
            <input className="ops-input" type="date" required value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            {my ? 'ရိတ်သိမ်းချိန် အဆုံး' : 'Harvest ends'}
            <input className="ops-input" type="date" required min={from} value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label>
            {my ? 'အတည်ပြုပြီး အားလပ်နိုင်စွမ်း (တန်)' : 'Confirmed free capacity (t)'}
            <input className="ops-input" type="number" min="0" step="any" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
          </label>
          <label>
            {my ? 'မည်သူ အတည်ပြုသနည်း' : 'Who confirmed it'}
            <input className="ops-input" maxLength={200} required={capacity !== ''} value={source} onChange={(e) => setSource(e.target.value)} />
          </label>
        </div>
        {rows.map((row, index) => (
          <fieldset className="aq-admin-form" key={index}>
            <legend>
              {my ? 'အကွက်' : 'Parcel'} {index + 1}
            </legend>
            {fields.map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  className="ops-input"
                  required
                  {...(key === 'area_ha' || key === 'yield_t_ha' ? { type: 'number', min: '0.001', step: 'any' } : { type: 'text', maxLength: 100 })}
                  value={row[key]}
                  onChange={(e) => setRows((old) => old.map((item, i) => (i === index ? { ...item, [key]: e.target.value } : item)))}
                />
              </label>
            ))}
            {rows.length > 1 ? (
              <button type="button" className="wb-button" onClick={() => setRows((old) => old.filter((_, i) => i !== index))}>
                {my ? 'ဖယ်ရန်' : 'Remove parcel'}
              </button>
            ) : null}
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="wb-button" onClick={() => setRows((old) => [...old, EMPTY])}>
            {my ? 'အကွက် ထပ်ထည့်ရန်' : 'Add parcel'}
          </button>
          <button className="wb-button" disabled={busy}>
            {my ? 'သိမ်းရန်' : 'Save outlook'}
          </button>
        </div>
        {message ? <p role="status">{message}</p> : null}
      </form>
    </details>
  );
}

export function HarvestOutlookView() {
  const my = useLang() === 'my';
  const state = useLoaded(getHarvestOutlooks);
  return (
    <section>
      <LoadState title={my ? 'ရိတ်သိမ်းမှု အလားအလာ' : 'Harvest outlook'} state={state} />
      <p className="is-quiet">
        {my
          ? 'ထည့်သွင်းထားသော ဧရိယာနှင့် အထွက်ကို မြှောက်ထားခြင်းသာ ဖြစ်သည်။ ခန့်မှန်းမော်ဒယ် မဟုတ်ပါ။'
          : 'This multiplies the area and yield people entered. It is not a model forecast.'}
      </p>
      <PlanForm onSaved={state.reload} />
      {state.data?.outlooks.length === 0 ? <p>{my ? 'အစီအစဉ် မရှိသေးပါ' : 'No outlook yet'}</p> : null}
      <ul className="aq-admin-list">
        {state.data?.outlooks.map((row) => (
          <li key={row.id}>
            <h3>
              {row.window_from} – {row.window_to}
            </h3>
            <p className="is-quiet">
              {my ? 'လယ်ယာ' : 'Farms in this plan'} {row.coverage.farms_in_plan} / {row.coverage.enrolled_farms}
              {row.capacity_source ? ` · ${my ? 'အတည်ပြုသူ' : 'capacity from'} ${row.capacity_source}` : ''}
            </p>
            <Figures value={row.now} />
            <details>
              <summary>
                {my ? 'မူလ အစီအစဉ်' : 'First version'} · {timeText(row.issued_at, my)}
              </summary>
              <Figures value={row.issued} />
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
