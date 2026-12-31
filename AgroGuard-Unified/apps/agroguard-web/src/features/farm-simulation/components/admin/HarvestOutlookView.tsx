import { useEffect, useState, type FormEvent } from 'react';
import { getHarvestOutlooks, getReportFarm, issueHarvestOutlook, type OutlookFigures, type ReportFarmDetail } from '../../lib/api.ts';
import { useLang } from '../../lib/i18n.ts';
import { Facts, FarmSelect, LoadState } from './AdminParts.tsx';
import { useAction, useLoaded } from './adminHooks.ts';
import { adminProblem, tonnesText, timeText } from './adminText.ts';

const EMPTY = { farm_id: '', parcel: '', area_ha: '', yield_t_ha: '' };
type Row = typeof EMPTY;

function Figures({ value }: { value: OutlookFigures }) {
  const my = useLang() === 'my';
  return (
    <>
      <Facts
        rows={[
          [my ? 'ရိတ်သိမ်းပြီး' : 'Already harvested', tonnesText(value.observed_t, my)],
          [my ? 'စီစဉ်ထား' : 'Still planned', tonnesText(value.planned_t, my)],
          [my ? 'စုစုပေါင်း မျှော်မှန်း' : 'Expected total', tonnesText(value.expected_t, my)],
          [my ? 'အခြောက်ခံနိုင်စွမ်း' : 'Drying capacity', tonnesText(value.capacity_t, my)],
          [my ? 'လိုအပ်နိုင်သည့် ပမာဏ' : 'Possible gap', tonnesText(value.gap_t, my)],
        ]}
      />
      {value.gap_t ? (
        <p>
          {my
            ? `${tonnesText(value.gap_t, my)} ကို အခြောက်ခံရန် နေရာ မလောက်နိုင်ပါ။ စက်ပိုင်ရှင်များကို မေးပါ။`
            : `${tonnesText(value.gap_t, my)} may have no place to dry. Ask the dryer owners before promising anything.`}
        </p>
      ) : null}
    </>
  );
}

function ParcelRow({ row, index, onChange, onRemove }: { row: Row; index: number; onChange: (row: Row) => void; onRemove?: () => void }) {
  const my = useLang() === 'my';
  const [farm, setFarm] = useState<ReportFarmDetail | null>(null);
  const [problem, setProblem] = useState<unknown>(null);

  useEffect(() => {
    setFarm(null);
    setProblem(null);
    if (!row.farm_id) return;
    const controller = new AbortController();
    getReportFarm(row.farm_id, controller.signal).then(setFarm, (error: unknown) => {
      if (!controller.signal.aborted) setProblem(error);
    });
    return () => controller.abort();
  }, [row.farm_id]);

  return (
    <fieldset className="aq-admin-form">
      <legend>
        {my ? 'အကွက်' : 'Parcel'} {index + 1}
      </legend>
      <FarmSelect value={row.farm_id} onChange={(farm_id) => onChange({ ...EMPTY, farm_id, yield_t_ha: row.yield_t_ha })} />
      <label>
        {my ? 'အကွက်' : 'Parcel'}
        <select
          className="ops-input"
          required
          disabled={!farm}
          value={row.parcel}
          onChange={(e) => {
            const found = farm?.parcel_list.find((item) => item.id === e.target.value);
            onChange({ ...row, parcel: e.target.value, area_ha: found?.area_ha ? String(found.area_ha) : '' });
          }}
        >
          <option value="">{row.farm_id ? (my ? 'ရွေးပါ' : 'Choose') : my ? 'လယ်ယာ အရင်ရွေးပါ' : 'Choose a farm first'}</option>
          {farm?.parcel_list.map((item) => (
            <option key={item.id} value={item.id}>
              {item.id}
            </option>
          ))}
        </select>
      </label>
      {problem ? <p role="alert">{adminProblem(problem, my)}</p> : null}
      <label>
        {my ? 'ဧရိယာ (ဟက်တာ)' : 'Area (ha)'}
        <input className="ops-input" type="number" min="0.001" step="any" required value={row.area_ha} onChange={(e) => onChange({ ...row, area_ha: e.target.value })} />
      </label>
      <label>
        {my ? 'စီစဉ်ထားသော အထွက် (တန်/ဟက်တာ)' : 'Planned yield (t/ha)'}
        <input className="ops-input" type="number" min="0.001" step="any" required value={row.yield_t_ha} onChange={(e) => onChange({ ...row, yield_t_ha: e.target.value })} />
      </label>
      {onRemove ? (
        <button type="button" className="wb-button" onClick={onRemove}>
          {my ? 'ဖယ်ရန်' : 'Remove parcel'}
        </button>
      ) : null}
    </fieldset>
  );
}

function PlanForm({ onSaved }: { onSaved: () => void }) {
  const my = useLang() === 'my';
  const { busy, message, run } = useAction(my);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [capacity, setCapacity] = useState('');
  const [source, setSource] = useState('');
  const [rows, setRows] = useState([{ key: 0, row: EMPTY }]);

  function save(event: FormEvent) {
    event.preventDefault();
    const plans = rows.map(({ row }) => ({ ...row, area_ha: Number(row.area_ha), yield_t_ha: Number(row.yield_t_ha) }));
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
          {my ? 'အတည်ပြုပြီး အားလပ်နိုင်စွမ်း (တန်)၊ မသိလျှင် ချန်ထားပါ' : 'Confirmed free capacity (t), leave empty if not known'}
          <input className="ops-input" type="number" min="0" step="any" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
        </label>
        <label>
          {my ? 'မည်သူ အတည်ပြုသနည်း' : 'Who confirmed it'}
          <input className="ops-input" maxLength={200} required={capacity !== ''} value={source} onChange={(e) => setSource(e.target.value)} />
        </label>
      </div>
      {rows.map(({ key, row }, index) => (
        <ParcelRow
          key={key}
          row={row}
          index={index}
          onChange={(next) => setRows((old) => old.map((item) => (item.key === key ? { key, row: next } : item)))}
          onRemove={rows.length > 1 ? () => setRows((old) => old.filter((item) => item.key !== key)) : undefined}
        />
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="wb-button" onClick={() => setRows((old) => [...old, { key: old[old.length - 1].key + 1, row: EMPTY }])}>
          {my ? 'အကွက် ထပ်ထည့်ရန်' : 'Add parcel'}
        </button>
        <button className="wb-button" disabled={busy}>
          {my ? 'သိမ်းရန်' : 'Save outlook'}
        </button>
      </div>
      {message ? <p role="status">{message}</p> : null}
    </form>
  );
}

export function HarvestOutlookView() {
  const my = useLang() === 'my';
  const state = useLoaded(getHarvestOutlooks);
  const [adding, setAdding] = useState(false);
  return (
    <section>
      <LoadState title={my ? 'ရိတ်သိမ်းမှု အလားအလာ' : 'Harvest outlook'} state={state} />
      <p className="is-quiet">
        {my
          ? 'ထည့်သွင်းထားသော ဧရိယာနှင့် အထွက်ကို မြှောက်ထားခြင်းသာ ဖြစ်သည်။ ခန့်မှန်းမော်ဒယ် မဟုတ်ပါ။'
          : 'This multiplies the area and yield people entered. It is not a model forecast.'}
      </p>
      <details onToggle={(e) => setAdding(e.currentTarget.open)}>
        <summary>{my ? 'အစီအစဉ်အသစ် ထည့်ရန်' : 'Add a new outlook'}</summary>
        {adding ? <PlanForm onSaved={state.reload} /> : null}
      </details>
      {state.data?.outlooks.length === 0 ? (
        <p>
          {my
            ? 'အစီအစဉ် မရှိသေးပါ။ မည်သည့်လယ်ယာများ ရိတ်မည်ကို သိလျှင် အသစ်ထည့်ပါ။'
            : 'No outlook yet. Add one when you know which farms will harvest and when.'}
        </p>
      ) : null}
      <ul className="aq-admin-list">
        {state.data?.outlooks.map((row) => {
          const without = row.coverage.farms_without_plan;
          return (
            <li key={row.id}>
              <h3>
                {row.window_from} – {row.window_to}
              </h3>
              <p className="is-quiet">
                {my ? 'ပါဝင်သော လယ်ယာ' : 'Farms in this plan'} {row.coverage.farms_in_plan} / {row.coverage.enrolled_farms}
                {row.capacity_source ? ` · ${my ? 'အတည်ပြုသူ' : 'capacity from'} ${row.capacity_source}` : ''}
              </p>
              {without.length ? (
                <p>
                  {my ? 'အစီအစဉ် မရသေးသော လယ်ယာ' : 'No plan from'}: {without.slice(0, 10).join(', ')}
                  {without.length > 10 ? ` +${without.length - 10}` : ''}.{' '}
                  {my ? 'သီးနှံ ပျက်စီးသည်ဟု မဆိုလိုပါ။' : 'This does not mean their crop failed.'}
                </p>
              ) : null}
              <Figures value={row.now} />
              <details>
                <summary>
                  {my ? 'မူလ အစီအစဉ်' : 'First version'} · {timeText(row.issued_at, my)}
                </summary>
                <Figures value={row.issued} />
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
