import { useCallback, useState, type FormEvent } from 'react';
import {
  getFarmReport,
  getFarmReportCsv,
  getReportFarm,
  reviewFarmRegion,
  type ReportFarm,
  type ReportTotals,
} from '../../lib/api.ts';
import { useLang } from '../../lib/i18n.ts';
import { MYANMAR_DIVISIONS } from '../../lib/myanmarLocations.ts';
import { Facts, LoadState } from './AdminParts.tsx';
import { useAction, useLoaded } from './adminHooks.ts';
import { areaText, countText, harvestText, reasonText } from './adminText.ts';

function regionName(id: string, my: boolean) {
  const found = MYANMAR_DIVISIONS.find((row) => row.id === id);
  return found ? (my ? found.my : found.name) : id;
}

function Totals({ totals }: { totals: ReportTotals }) {
  const my = useLang() === 'my';
  return (
    <Facts
      rows={[
        [my ? 'လယ်ယာ' : 'Farms', countText(totals.farms)],
        [my ? 'အသုံးပြုသူ' : 'Users', countText(totals.users)],
        [
          my ? 'ဧရိယာ' : 'Area',
          areaText(totals.area_ha, my) +
            (totals.farms_unknown_area ? (my ? ` (${totals.farms_unknown_area} ခု မသိ)` : ` (${totals.farms_unknown_area} not known)`) : ''),
        ],
        [my ? 'ရိတ်သိမ်းမှု မှတ်တမ်းရှိသော လယ်ယာ' : 'Farms with a harvest record', `${totals.reporting_farms} / ${totals.farms}`],
        [my ? 'ရိတ်သိမ်းမှု' : 'Recorded harvest', harvestText(totals.harvest_kg, my)],
      ]}
    />
  );
}

const NO_PLACE = ['no_location', 'location_outside_country', 'farm_file_unreadable'];

type Changed = (message: string) => void;

function FarmDetail({ farmId, onChanged }: { farmId: string; onChanged: Changed }) {
  const my = useLang() === 'my';
  const state = useLoaded(useCallback((signal: AbortSignal) => getReportFarm(farmId, signal), [farmId]));
  const { busy, message, run } = useAction(my);
  const [region, setRegion] = useState('');
  const [reason, setReason] = useState('');
  const farm = state.data;

  function save(event: FormEvent) {
    event.preventDefault();
    const done = `${my ? 'တိုင်း/ပြည်နယ် သိမ်းပြီးပါပြီ' : 'Region saved'}: ${farm?.name ?? farmId}, ${regionName(region, my)}`;
    void run(() => reviewFarmRegion(farmId, region, reason.trim()), done, () => onChanged(done));
  }

  return (
    <div>
      <LoadState title={farm?.name ?? farmId} state={state} />
      {farm ? (
        <>
          <h3>{my ? 'အသုံးပြုသူများ' : 'Users'}</h3>
          <p>{farm.users.map((user) => user.name).join(', ') || (my ? 'ချိတ်ဆက်ထားသူ မရှိပါ' : 'No user is linked to this farm')}</p>
          <h3>{my ? 'ရိတ်သိမ်းမှု မှတ်တမ်းများ' : 'Harvest records'}</h3>
          {farm.harvests.length ? (
            <ul className="aq-admin-list">
              {farm.harvests.map((row) => (
                <li key={row.id}>
                  {row.harvested_on} · {row.parcel} · {countText(row.fresh_kg)} {my ? 'ကီလို' : 'kg'}
                  {row.corrected_at ? (my ? ' · ပြင်ပြီး' : ' · corrected') : ''}
                  {row.counted ? '' : my ? ' · စုစုပေါင်းတွင် မပါ' : ' · not in the total'}
                </li>
              ))}
            </ul>
          ) : (
            <p>{my ? 'မှတ်တမ်းမရှိပါ' : 'None recorded'}</p>
          )}
          <h3>{my ? 'တည်နေရာ' : 'Location'}</h3>
          <p>
            {farm.location ? `${farm.location.join(', ')} · ` : ''}
            {farm.region ? regionName(farm.region, my) : reasonText(farm.location_status, my)}
          </p>
          {NO_PLACE.includes(farm.location_status) ? (
            <p>
              {my
                ? 'လယ်ယာက တည်နေရာကို အရင် ပြင်ရမည်။ IT က လယ်ယာတည်နေရာကို မပြင်နိုင်ပါ။'
                : 'The farm must correct its location first. IT cannot change a farm location.'}
            </p>
          ) : (
            <form className="aq-admin-form" onSubmit={save}>
              <label>
                {my ? 'တိုင်း/ပြည်နယ်' : 'Region or state'}
                <select className="ops-input" required value={region} onChange={(e) => setRegion(e.target.value)}>
                  <option value="">{my ? 'ရွေးပါ' : 'Choose'}</option>
                  {MYANMAR_DIVISIONS.map((row) => (
                    <option key={row.id} value={row.id}>
                      {my ? row.my : row.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {my ? 'မည်သို့ စစ်ခဲ့သနည်း' : 'How you checked it'}
                <input className="ops-input" required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <button className="wb-button" disabled={busy || !region || !reason.trim()}>
                {my ? 'သိမ်းရန်' : 'Save region'}
              </button>
            </form>
          )}
          {message ? <p role="status">{message}</p> : null}
        </>
      ) : null}
    </div>
  );
}

function FarmList({ farms, onChanged }: { farms: ReportFarm[]; onChanged: Changed }) {
  const my = useLang() === 'my';
  const [open, setOpen] = useState('');
  return (
    <ul className="aq-admin-list">
      {farms.map((farm) => (
        <li key={farm.farm_id}>
          <div className="aq-admin-row">
            <div>
              <strong>{farm.name ?? farm.farm_id}</strong> {farm.name ? farm.farm_id : ''}
              <p className="is-quiet">
                {areaText(farm.area_ha, my)} · {farm.users} {my ? 'ဦး' : farm.users === 1 ? 'user' : 'users'} · {harvestText(farm.harvest_kg, my)}
                {farm.region ? '' : ` · ${reasonText(farm.location_status, my)}`}
              </p>
            </div>
            <button
              type="button"
              className="wb-button"
              aria-expanded={open === farm.farm_id}
              onClick={() => setOpen(open === farm.farm_id ? '' : farm.farm_id)}
            >
              {open === farm.farm_id ? (my ? 'ပိတ်ရန်' : 'Close') : my ? 'ကြည့်ရန်' : 'Open farm'}
            </button>
          </div>
          {open === farm.farm_id ? <FarmDetail farmId={farm.farm_id} onChanged={onChanged} /> : null}
        </li>
      ))}
    </ul>
  );
}

async function download() {
  const href = URL.createObjectURL(new Blob(['\ufeff', await getFarmReportCsv()], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = href;
  link.download = 'farm-report.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function FarmReportView() {
  const my = useLang() === 'my';
  const state = useLoaded(getFarmReport);
  const { busy, message, run } = useAction(my);
  const [saved, setSaved] = useState('');
  const report = state.data;

  function changed(text: string) {
    setSaved(text);
    state.reload();
  }

  return (
    <section>
      <LoadState
        title={my ? 'စာရင်းသွင်းထားသော လယ်ယာများ' : 'Enrolled farms'}
        state={state}
        action={
          <button type="button" className="wb-button" disabled={busy || !report} onClick={() => void run(download, my ? 'ဖိုင် အသင့်ဖြစ်ပြီ' : 'File ready')}>
            {my ? 'ဖိုင်ထုတ်ရန်' : 'Export file'}
          </button>
        }
      />
      {message ? <p role="status">{message}</p> : null}
      {saved ? <p role="status">{saved}</p> : null}
      {report ? (
        <>
          <Totals totals={report.totals} />
          {report.countries.map((country) => (
            <div key={country.country}>
              <h3>{country.country === 'MM' ? (my ? 'မြန်မာ' : 'Myanmar') : country.country}</h3>
              {country.regions.map((region) => (
                <details key={region.region}>
                  <summary>
                    {regionName(region.region, my)} · {region.totals.farms} {my ? 'လယ်ယာ' : region.totals.farms === 1 ? 'farm' : 'farms'}
                  </summary>
                  <Totals totals={region.totals} />
                  <FarmList farms={region.farms} onChanged={changed} />
                </details>
              ))}
            </div>
          ))}
          <h3>
            {my ? 'တည်နေရာ မသေချာသေးသော လယ်ယာများ' : 'Farms without a checked location'} · {report.unlocated.totals.farms}
          </h3>
          {report.unlocated.farms.length ? (
            <>
              <p>
                {my
                  ? 'လယ်ယာကိုဖွင့်၊ တည်နေရာကို ယုံကြည်ရသော မှတ်တမ်းနှင့် တိုက်စစ်ပြီး တိုင်း/ပြည်နယ် ရွေးပါ။'
                  : 'Open a farm, compare its location with a record you trust, then choose the region.'}
              </p>
              <FarmList farms={report.unlocated.farms} onChanged={changed} />
            </>
          ) : (
            <p>{my ? 'မရှိပါ' : 'None'}</p>
          )}
          <p className="is-quiet">
            {my
              ? 'တစ်ကွက်လုံး ချိန်တွယ်ထားသော မှတ်တမ်းများသာ ပါသည်။ မှတ်တမ်းမရှိခြင်းသည် အထွက်မရှိဟု မဆိုလိုပါ။'
              : 'Totals use whole-field weighings only. No record does not mean no harvest.'}
          </p>
        </>
      ) : null}
    </section>
  );
}
