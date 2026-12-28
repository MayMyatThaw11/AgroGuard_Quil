import React, { useEffect, useState } from 'react';
import { request } from '../lib/api';
import { useLang } from '../lib/i18n';
import { localFrame } from '../lib/fieldsim/localFrame';
import type { FarmTarget } from '../lib/farmview/farmTarget';
import { irrigationVolume, pointReading, waterPreview, type PointWeather } from '../lib/conditions';
import type { ScenarioContext } from '../lib/scenario';
import './Conditions.css';

export function Conditions({
  target,
  context,
  active,
}: {
  active: boolean;
  target: FarmTarget;
  context: ScenarioContext;
}) {
  const field = target.fields.find((f) => f.id === context.parcel_id);
  const origin = field && localFrame(field.ring)?.origin;
  const my = useLang() === 'my';
  if (
    !origin ||
    target.id !== context.farm_id ||
    (target.kind === 'own') !== (context.mode === 'authorized') ||
    (target.contract ?? null) !== context.contract_hash ||
    !Number.isFinite(origin.lat + origin.lon) ||
    Math.abs(origin.lat) > 90 ||
    Math.abs(origin.lon) > 180
  ) {
    return <p>{my ? 'လယ်ကွက်တည်နေရာ ပြန်ရွေးပါ။' : 'Select a field with a verified location.'}</p>;
  }
  return (
    <Point
      active={active}
      key={JSON.stringify([context, origin])}
      {...origin}
      context={context}
      my={my}
    />
  );
}

function Point({
  lat,
  lon,
  context,
  my,
  active,
}: {
  active: boolean;
  lat: number;
  lon: number;
  context: ScenarioContext;
  my: boolean;
}) {
  const t = (en: string, mm: string) => (my ? mm : en);
  const [report, setReport] = useState<PointWeather | null>();
  const [attempt, setAttempt] = useState(0);
  const [values, setValues] = useState<Record<string, string>>({});
  const [manual, setManual] = useState('');
  useEffect(() => {
    if (!active) return;
    setReport(undefined);
    const controller = new AbortController();
    let timer: number | undefined;
    request<PointWeather>(
      `/api/v1/agriquill/weather/now?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`,
      { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) },
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        const reading = pointReading(data, lat, lon, Date.now());
        setReport(reading ? data : null);
        if (reading) {
          setManual('');
          timer = window.setTimeout(
            () => setReport(null),
            Math.max(0, reading.timestamp + 3600000 - Date.now()),
          );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setReport(null);
      });
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [active, attempt, lat, lon]);
  const reading = report && pointReading(report, lat, lon, Date.now());
  const volume = irrigationVolume(values.area ?? '', values.target ?? '', values.rain ?? '');
  const depth = waterPreview(values.depth ?? '', values.change ?? '');
  const input = (id: string, label: string) => (
    <label>
      {label}
      <input
        type="number"
        step="any"
        min={id === 'change' ? undefined : 0}
        value={values[id] ?? ''}
        onChange={(e) => setValues({ ...values, [id]: e.currentTarget.value })}
      />
    </label>
  );
  return (
    <section className="aq-conditions">
      <h3>
        {t('Conditions', 'ရာသီဥတု')} · {context.parcel_id} · {context.crop_id}
      </h3>
      <small>
        {t('Approximate grid query', 'ခန့်မှန်းတည်နေရာ')} · {lat.toFixed(2)}, {lon.toFixed(2)}
      </small>
      <div role="status">
        {reading && report ? (
          <>
            <strong className="tabular-nums">{reading.temp} °C</strong> · {t('Wind', 'လေ')}{' '}
            <span className="tabular-nums">{reading.wind ?? '—'}</span> m/s · {t('Rain', 'မိုး')}{' '}
            <span className="tabular-nums">{reading.rain ?? '—'}</span> mm
            {reading.rain != null && ' / ' + Number(report.interval_s) / 60 + ' min'}
            <p>
              {report.provider} ·{' '}
              {new Date(reading.timestamp).toLocaleString('en-GB', { timeZone: 'Asia/Yangon' })} MMT
            </p>
            <small>
              {t(
                'Area estimate. Recheck field conditions before planning irrigation.',
                'ဒေသအတွက် ခန့်မှန်းချက်။ ရေမသွင်းမီ လယ်ကွက် ပြန်စစ်ပါ။',
              )}
            </small>
          </>
        ) : report === undefined ? (
          t('Checking weather…', 'ရာသီဥတု စစ်ဆေးနေသည်…')
        ) : (
          t(
            'No verified area report under one hour old.',
            'တစ်နာရီအတွင်း စစ်ဆေးထားသော အချက်အလက် မရှိပါ။',
          )
        )}
      </div>
      {report !== undefined && (
        <button
          className="wb-button"
          type="button"
          onClick={() => {
            setReport(undefined);
            setAttempt((a) => a + 1);
          }}
        >
          {t('Refresh weather', 'ပြန်စစ်ရန်')}
        </button>
      )}
      <details open>
        <summary>{t('Irrigation volume · simulation', 'သွင်းရေပမာဏ · သရုပ်ပြ')}</summary>
        {report === null && (
          <label>
            {t('Manual scenario temperature (°C)', 'ကိုယ်တိုင်ထည့် အပူချိန် (°C)')}
            <input
              type="number"
              step="any"
              value={manual}
              onChange={(e) => setManual(e.currentTarget.value)}
            />
            <small>
              {t(
                'Reference note only; does not alter net standing-water deficit.',
                'ရည်ညွှန်းမှတ်သားရန်သာ ဖြစ်ပြီး အသားတင် ရေလိုအပ်ချက် တွက်ချက်မှုတွင် မပါဝင်ပါ။',
              )}
            </small>
            {manual && (
              <button type="button" className="wb-button" onClick={() => setManual('')}>
                {t('Remove', 'ဖယ်ရန်')}
              </button>
            )}
          </label>
        )}
        <p>
          {t(
            'Net standing-water deficit only (10 × ha × max(0, target − retained rain)). Excludes percolation, seepage, and conveyance losses; gross pump volume will be higher.',
            'အသားတင် ရေလိုအပ်ချက်သာ တွက်ချက်ထားသည် (စိမ့်ဝင်ဆုံးရှုံးမှုနှင့် ရေပို့စဉ် ဆုံးရှုံးမှုများ မပါဝင်ပါ)။',
          )}
        </p>
        <div>
          {input('area', t('Simulated area', 'ယူဆဧရိယာ') + ' (ha)')}
          {input('target', t('Required water', 'လိုအပ်ရေ') + ' (mm)')}
          {input('rain', t('Assumed retained rain', 'ယူဆထားသော ကျန်မိုးရေ') + ' (mm)')}
        </div>
        <output className="tabular-nums">
          {volume == null
            ? t('Enter area and both depths', 'ဧရိယာနှင့် ရေအနက်နှစ်ခု ထည့်ပါ။')
            : volume.toLocaleString() + ' m³'}
        </output>
      </details>
      <details>
        <summary>{t('Flood depth · simulation', 'ရေလွှမ်းအနက် · သရုပ်ပြ')}</summary>
        <p>
          {t('Grid elevation', 'ခန့်မှန်းမြေအမြင့်')} · {reading?.elevation ?? '—'} m ·{' '}
          {t(
            'Naive depth sum only (excludes infiltration, percolation, and drainage). Local terrain uncertainty unknown; not a flood warning.',
            'ရိုးရှင်းသော ပေါင်းစပ်အနက်သာ ဖြစ်သည် (စိမ့်ဝင်မှုနှင့် ရေနုတ်မြောင်းထွက်မှု မပါဝင်ပါ)။ ရေဘေးသတိပေးချက် မဟုတ်ပါ။',
          )}
        </p>
        <div>
          {input('depth', t('Assumed standing depth', 'ယူဆရေအနက်') + ' (cm)')}
          {input('change', t('Rise (+) or fall (−)', 'တက် (+) သို့မဟုတ် ကျ (−)') + ' (cm)')}
        </div>
        <output className="tabular-nums">
          {depth == null
            ? t('Enter depth and change', 'အနက်နှင့် ပြောင်းလဲမှု ထည့်ပါ။')
            : depth.toLocaleString() + ' cm'}
        </output>
      </details>
    </section>
  );
}
