import { useEffect, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { request } from '../lib/api';
import { useLang } from '../lib/i18n';
import { CropArt } from './CropArt';
import './regional-records.css';

export type Benchmark = {
  benchmark_id: string;
  version: string;
  region_id: string;
  region_name: string;
  crop_id: string;
  season: string;
  reporting_period: string;
  available_on: string;
  source_id: string;
  source_table: string;
  source_page: number;
  publisher: string;
  publication: string;
  sha256: string;
  revised: boolean;
  yield_tonnes_per_ha: number;
  raw_harvested_acres: number;
  raw_production_ton: number;
  area_factor: number;
  mass_factor: number;
  harvested_area_ha: number;
  production_tonnes: number;
};

type Release = {
  version: string;
  rows: Benchmark[];
  regions: string[];
  periods: string[];
  crops: Record<string, string>;
  coverage: number;
  comparisons?: Record<
    string,
    {
      previous: Benchmark | null;
      change_tonnes_per_ha: number | null;
      reason: string | null;
    }
  >;
  floods: Record<
    string,
    {
      period: string;
      damage_mmk: string | null;
      loss_mmk: string | null;
      sector: string;
      source_page: string;
    }
  >;
  runs: {
    year: number;
    experiment: string;
    cutoff: string;
    fit: number;
    score: number;
    warnings: number;
  }[];
  metrics: {
    year: string;
    experiment: string;
    group: string;
    label: string;
    model: string;
    n: string;
    mae: string;
    rmse: string;
    wape_pct: string;
  }[];
};

const names: Record<string, string> = {
  last: 'Last available',
  mean: 'Mean',
  ridge: 'Ridge',
  xgb: 'XGBoost',
  mlp: 'MLP',
  hybrid: 'Hybrid',
};

export function RegionalRecords({
  onCompare,
  initialRegion,
  initialCrop,
}: {
  onCompare: (row: Benchmark) => void;
  initialRegion?: string | null;
  initialCrop?: string;
}) {
  const my = useLang() === 'my';
  const t = (en: string, mm: string) => (my ? mm : en);
  const [region, setRegion] = useState(initialRegion ?? 'Ayeyarwady');
  const [crop, setCrop] = useState(
    initialCrop && ['paddy', 'maize', 'cassava', 'tea', 'coffee', 'sugarcane'].includes(initialCrop)
      ? initialCrop
      : 'paddy',
  );
  const [period, setPeriod] = useState('2024-2025');
  const [attempt, retry] = useState(0);
  const [scope, setScope] = useState('all');
  const [result, setResult] = useState<{ key: string; data?: Release }>();
  const query = new URLSearchParams({ crop_id: crop, reporting_period: period }).toString();
  const key = query + '#' + attempt;

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    let active = true;
    request<Release>('/api/v1/agriquill/regional/benchmarks?' + query, { signal: ctrl.signal })
      .then((data) => {
        if (
          data.rows.some(
            (r) =>
              r.version !== data.version || r.crop_id !== crop || r.reporting_period !== period,
          )
        )
          throw Error('Scope changed');
        if (active) setResult({ key, data });
      })
      .catch(() => {
        if (active) setResult({ key });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [key, query, crop, period]);

  const data = result?.key === key ? result.data : undefined;
  const flood = data?.floods[region];
  const missing = t('No record', 'မှတ်တမ်းမရှိပါ');
  const options = result?.data;
  const season = (s: string) =>
    s === 'unspecified' ? t('Season unspecified', 'ရာသီ မဖော်ပြပါ') : s;
  return (
    <section className="aq-regional">
      <h2>{t('Myanmar · Regional records', 'မြန်မာ · ဒေသအလိုက် မှတ်တမ်းများ')}</h2>
      <p>
        {t(
          'Historical statistics · No live farm or GDP estimates',
          'သမိုင်းမှတ်တမ်းသာ ဖြစ်သည်။ လက်ရှိ စိုက်ခင်း သို့မဟုတ် GDP ခန့်မှန်းချက် မဟုတ်ပါ။',
        )}
      </p>
      {initialCrop && (!initialRegion || region !== initialRegion || initialCrop !== crop) && (
        <p>
          {t(
            'Browsing regional history. The selection does not match a verified field and crop.',
            'ရွေးထားသော လယ်ကွက်နှင့် သီးနှံ ကိုက်ညီမှုမရှိပါ။',
          )}
        </p>
      )}
      {options && (
        <div className="aq-region-filters">
          <label>
            {t('Crop', 'သီးနှံ')}
            <select value={crop} onChange={(e) => setCrop(e.target.value)}>
              {Object.entries(options.crops).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Period', 'ကာလ')}
            <select value={period} onChange={(e) => setPeriod(e.target.value)}>
              {options.periods.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            {t('Region', 'ဒေသ')}
            <select value={region} onChange={(e) => setRegion(e.target.value)}>
              {options.regions.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {!data &&
        (result?.key !== key ? (
          <p role="status">{t('Loading records…', 'မှတ်တမ်း ရယူနေသည်…')}</p>
        ) : (
          <p role="alert">
            {t(
              'Regional archive unavailable. Independent scenarios still work.',
              'ဒေသမှတ်တမ်း မရပါ။ သီးခြား တွက်ချက်နိုင်ပါသည်။',
            )}
            <button className="wb-button" onClick={() => retry((v) => v + 1)}>
              {t('Retry', 'ပြန်ကြိုးစားပါ')}
            </button>
          </p>
        ))}
      {data && (
        <>
          <h3>
            <CropArt crop={crop} /> {region} · {data.crops[crop]} · {period}
          </h3>
          {!data.rows.some((r) => r.region_id === region) && (
            <p>
              {missing} · {t('No reconciled row for this selection', 'ကိုက်ညီသော အချက်အလက် မရှိပါ')}
            </p>
          )}
          {data.rows
            .filter((r) => r.region_id === region)
            .map((r) => {
              const comparison = data.comparisons?.[r.benchmark_id];
              const previous = comparison?.previous;
              const change = comparison?.change_tonnes_per_ha;
              const paired =
                previous &&
                change != null &&
                previous.version === r.version &&
                previous.region_id === r.region_id &&
                previous.crop_id === r.crop_id &&
                previous.season === r.season &&
                previous.reporting_period < r.reporting_period;
              return (
                <article key={r.benchmark_id} className="aq-yield">
                  <dl className="aq-measures">
                    <div>
                      <dt>{t('Harvested yield', 'ရိတ်သိမ်း အထွက်နှုန်း')}</dt>
                      <dd>{r.yield_tonnes_per_ha.toFixed(2)} t/ha</dd>
                      <dd>{season(r.season)}</dd>
                    </div>
                    {paired ? (
                      <div>
                        <dt>
                          {t('Change since', 'နှိုင်းယှဉ်သည့်ကာလ')} <span>{previous.reporting_period}</span>
                        </dt>
                        <dd>
                          {change.toLocaleString('en-US', {
                            signDisplay: 'exceptZero',
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{' '}
                          t/ha
                        </dd>
                        <dd>
                          {t('Earlier yield', 'ယခင်အထွက်နှုန်း')} ·{' '}
                          <span>{previous.yield_tonnes_per_ha.toFixed(2)} t/ha</span>
                        </dd>
                      </div>
                    ) : (
                      <div>
                        <dt>{t('Earlier yield', 'ယခင်အထွက်နှုန်း')}</dt>
                        <dd className="aq-unavailable">
                          {comparison?.reason === 'no_earlier_record'
                            ? t(
                                'No earlier record for this season',
                                'ဤရာသီအတွက် အစောပိုင်းမှတ်တမ်း မရှိပါ',
                              )
                            : t('Comparison unavailable', 'နှိုင်းယှဉ်၍ မရပါ')}
                        </dd>
                      </div>
                    )}
                  </dl>
                  <details>
                    <summary>
                      {t('Source', 'ရင်းမြစ်')} · {r.source_id} · {r.source_table} · PDF{' '}
                      {r.source_page}
                    </summary>
                    <p>
                      {r.production_tonnes.toLocaleString()} t ÷{' '}
                      {r.harvested_area_ha.toLocaleString()} ha
                    </p>
                    {paired && (
                      <p>
                        {t(
                          'Nearest earlier record for this crop, region and season',
                          'သီးနှံ၊ ဒေသနှင့် ရာသီ တူညီသည့် အနီးဆုံး အစောပိုင်းမှတ်တမ်း',
                        )}{' '}
                        · {previous.reporting_period} → {r.reporting_period} · {previous.source_id}{' '}
                        · {previous.source_table} · PDF {previous.source_page}
                        <br />
                        {t(
                          'Change uses unrounded yields across these two periods.',
                          'ကာလနှစ်ခု၏ မူရင်းတန်ဖိုးများဖြင့် တွက်ချက်ထားသည်။',
                        )}
                      </p>
                    )}
                    <p>
                      {r.publisher} · {r.publication} · {r.region_name}
                    </p>
                    <p>
                      {t('Catalogue entry', 'စာရင်းသွင်းရက်')} {r.available_on} ·{' '}
                      {r.revised ? t('Revised', 'ပြင်ဆင်ထားသည်') : t('Reported', 'ဖော်ပြထားသည်')}
                    </p>
                    <p>
                      {r.raw_harvested_acres} ac × {r.area_factor} ha/ac (1 ac = 0.404686 ha)
                      <br />
                      {r.raw_production_ton} long tons × {r.mass_factor} t/long ton (1 long ton =
                      1.01605 t; 1 basket paddy ≈ 20.865 kg)
                    </p>
                    <p>SHA-256 · {r.sha256}</p>
                  </details>
                  {crop === 'paddy' && r.season === 'unspecified' && (
                    <button className="wb-button" onClick={() => onCompare(r)}>
                      {t('Preview rice assumption', 'စပါးအထွက်နှုန်း ယူဆချက်ကို ကြည့်ရန်')}
                      <ArrowRight size={15} aria-hidden />
                    </button>
                  )}
                </article>
              );
            })}
          <details open>
            <summary>
              {t('Coverage', 'အကျုံးဝင်မှု')} · {data.coverage}/{data.regions.length}
            </summary>
            <table>
              <thead>
                <tr>
                  <th>{t('Area', 'ဒေသ')}</th>
                  <th>t/ha</th>
                </tr>
              </thead>
              <tbody>
                {[...data.regions.filter((r) => r !== 'Naypyidaw'), 'Naypyidaw'].map((id) => {
                  const rows = data.rows.filter((r) => r.region_id === id);
                  return (
                    <tr key={id}>
                      <td>
                        <button aria-pressed={region === id} onClick={() => setRegion(id)}>
                          {region === id && <Check size={15} aria-hidden />}
                          {id === 'Naypyidaw'
                            ? t('Nay Pyi Taw · Union territory', 'နေပြည်တော် ပြည်ထောင်စုနယ်မြေ')
                            : id}
                        </button>
                      </td>
                      <td>
                        {rows.map((r) => (
                          <div key={r.benchmark_id}>
                            {r.yield_tonnes_per_ha.toFixed(2)}{' '}
                            {r.season !== 'unspecified' && season(r.season)}
                          </div>
                        ))}
                        {!rows.length && missing}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </details>
          <details>
            <summary>
              {t('Floods and landslides · 2015', 'ရေကြီးခြင်းနှင့် မြေပြိုခြင်း · ၂၀၁၅')} · {region}
            </summary>
            {flood ? (
              <>
                <p>
                  {flood.period} · {flood.sector}
                </p>
                <p>
                  {t('Estimated damage', 'ပျက်စီးမှု ခန့်မှန်း')} ·{' '}
                  {flood.damage_mmk ? Number(flood.damage_mmk).toLocaleString() + ' MMK' : missing}
                </p>
                <p>
                  {t('Estimated loss', 'ဆုံးရှုံးမှု ခန့်မှန်း')} ·{' '}
                  {flood.loss_mmk ? Number(flood.loss_mmk).toLocaleString() + ' MMK' : missing}
                </p>
                <p>World Bank · Table 6 · PDF {flood.source_page}</p>
              </>
            ) : (
              <p>{missing}</p>
            )}
          </details>
          <details>
            <summary>
              {t('Archived model comparison · t/ha', 'မော်ဒယ် နှိုင်းယှဉ်ချက် · t/ha')}
            </summary>
            <p>
              {t(
                'Two reporting labels of lag. Catalogue dates approximate availability. Fixed holdout regions Mandalay and Shan. Neural and hybrid errors varied on rerun. WAPE % = Weighted Absolute Percentage Error (Σ|y − ŷ| / Σ|y| × 100). No live model.',
                'နှစ်ကာလ နှစ်ခု နောက်ကျသော အချက်အလက်ကို သုံးသည်။ စာရင်းသွင်းရက်ကို ခန့်မှန်းသုံးသည်။ မန္တလေးနှင့် ရှမ်းကို ခွဲစမ်းသည်။ WAPE % = Weighted Absolute Percentage Error (Σ|y − ŷ| / Σ|y| × 100)။ လက်ရှိခန့်မှန်းချက် မဟုတ်ပါ။',
              )}
            </p>
            <label>
              {t('Evaluation group', 'စမ်းသပ်အုပ်စု')}
              <select value={scope} onChange={(e) => setScope(e.target.value)}>
                <option value="all">{t('All', 'အားလုံး')}</option>
                <option value="region_id">{region}</option>
                <option value="crop_id">{data.crops[crop]}</option>
              </select>
            </label>
            {data.runs.map((run) => {
              const scores = data.metrics.filter(
                (m) =>
                  m.year === String(run.year) &&
                  m.experiment === run.experiment &&
                  m.group === scope &&
                  (scope === 'all' || m.label === (scope === 'crop_id' ? crop : region)),
              );
              return (
                <article key={run.experiment + run.year}>
                  <b>
                    {run.year === 2023 ? t('Validation', 'စိစစ်ခြင်း') : t('Test', 'စမ်းသပ်ခြင်း')}{' '}
                    · {run.experiment} · {run.cutoff}
                  </b>
                  <p>
                    {t('Fit / scored', 'လေ့ကျင့် / စမ်းသပ်')} {run.fit} / {run.score} ·{' '}
                    {t('Convergence warnings', 'သတိပေးချက်')} {run.warnings}
                  </p>
                  {!scores.length ? (
                    <p>{missing}</p>
                  ) : (
                    <table>
                      <thead>
                        <tr>
                          <th>n={scores[0].n}</th>
                          <th>MAE</th>
                          <th>RMSE</th>
                          <th>WAPE %</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scores.map((m) => (
                          <tr key={m.model}>
                            <td>{names[m.model] ?? m.model}</td>
                            {[m.mae, m.rmse, m.wape_pct].map((v, i) => (
                              <td key={i}>{v ? Number(v).toFixed(4) : '—'}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </article>
              );
            })}
            <p>SHA-256 · {data.version}</p>
          </details>
        </>
      )}
    </section>
  );
}
