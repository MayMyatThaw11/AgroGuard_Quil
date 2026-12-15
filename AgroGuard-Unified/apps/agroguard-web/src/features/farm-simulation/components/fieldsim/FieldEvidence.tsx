import React, { useEffect, useState } from 'react';
import { getDeviceReading, getRadar, getSatellite, type MonitoringPaddy } from '../../lib/api.ts';
import { devices, impact, validReading, type Device } from '../../lib/farmview/fieldEvidence.ts';
import type { FarmTarget, TargetField } from '../../lib/farmview/farmTarget.ts';
import { activeLocale, useT } from '../../lib/i18n.ts';
import { useBenchmark, benchmarkLine, useLoaded } from '../../lib/farmmap/farmLive.ts';
import type { Farm } from '../../lib/farmmap/farmMapTypes.ts';
import { FarmMark } from '../FarmMark.tsx';

const format = (n: number | null) => (n === null ? '—' : n.toLocaleString(activeLocale(), { maximumFractionDigits: 3 }));

function Probe({ device, health }: { device: Device; health: MonitoringPaddy['sensor'] }) {
  const t = useT();
  const [reading, setReading] = useState<Awaited<ReturnType<typeof getDeviceReading>>['reading']>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    async function poll() {
      try {
        const data = await getDeviceReading(device.id, device.metric, AbortSignal.any([signal, AbortSignal.timeout(10000)]));
        if (!signal.aborted) setReading(data.reading ?? null);
      } catch {
        if (!signal.aborted) setReading(null);
      }
      if (!signal.aborted) timer = window.setTimeout(poll, 20000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [device.id, device.metric]);
  const state = reading && validReading(reading, device, Date.now());
  return (
    <article className="fv-probe">
      <b>{device.id}</b>
      <span>
        {t(device.scope === 'field' ? 'farmMap.sim.parcel' : 'farmMap.own.yourFarm')} · {device.metric.replaceAll('_', ' ')}
      </span>
      {reading && state && state !== 'invalid' ? (
        <>
          <strong>
            {reading.value} {reading.unit} · {t(state === 'recent' ? 'fieldLab.recent' : 'fieldLab.stale')}
          </strong>
          <span>
            {reading.source} · {new Date(reading.observed_at).toLocaleString(activeLocale())}
          </span>
        </>
      ) : (
        t(reading === undefined ? 'farmMap.common.loading' : 'farmMap.common.unavailable')
      )}
      {health?.device_id === device.id && device.metric === 'water_depth_cm' && (
        <span>{[health.status, ...(health.issues ?? [])].join(' · ')}</span>
      )}
    </article>
  );
}

export function Sensors({ target, field, paddy }: { target: FarmTarget; field: TargetField | null; paddy?: MonitoringPaddy }) {
  const t = useT();
  const list = devices(target.farmSensors, field?.sensors);
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <FarmMark name="sensor" size={18} />
        {t('fieldLab.devices')} · {list.length}
      </summary>
      {open && (
        <div>
          {list.map((device) => (
            <Probe key={JSON.stringify(device)} device={device} health={paddy?.sensor} />
          ))}
          {list.length === 0 && <span>{t('farmMap.common.unavailable')}</span>}
        </div>
      )}
    </details>
  );
}

export function Forecast({ paddy, report }: { paddy?: MonitoringPaddy; report?: import('../../lib/api.ts').FarmMonitoring }) {
  const t = useT();
  const model = paddy?.model;
  const stamp = report?.generated_at;
  return (
    <section className="fv-block">
      <b>
        <FarmMark name="water" size={18} />
        {t('farmMap.own.forecast')} · cm
      </b>
      {stamp && <span>{new Date(stamp).toLocaleString(activeLocale())}</span>}
      {model && (
        <span>
          {t('farmMap.own.kalman')} · {model.source ?? t('farmMap.common.unavailable')}
        </span>
      )}
      {paddy?.sensor && <span>{[paddy.sensor.device_id, paddy.sensor.status, ...paddy.sensor.issues].join(' · ')}</span>}
      {report?.missing?.map((m) => (
        <span key={m.field}>{m.reason}</span>
      ))}
      {model && model.band && model.band_dates.length ? (
        <>
          <div className="fv-line">
            <span>P10 – P90</span>
            <b>P50</b>
          </div>
          {model.band_dates.map((day, i) => (
            <div key={day} className="fv-line">
              <time>{day}</time>
              <span>
                {format(model.band!.p10[i] ?? null)} – {format(model.band!.p90[i] ?? null)}
              </span>
              <b>{format(model.band!.p50[i] ?? null)}</b>
            </div>
          ))}
          {model.flags.map((flag, i) => (
            <span key={i}>
              {flag.observed_at} · {flag.meaning} · {flag.status}
            </span>
          ))}
          {model.shadow?.reason && <span>{model.shadow.reason}</span>}
        </>
      ) : (
        <span>{paddy?.missing.map((m) => m.reason).join(' · ') || t('farmMap.common.unavailable')}</span>
      )}
    </section>
  );
}

export function RemoteLayers({ farm, field }: { farm: string; field: string }) {
  const t = useT();
  const experimental = new URLSearchParams(window.location.search).has('experimental');
  const optical = useLoaded(() => getSatellite(farm), [farm]);
  const radar = useLoaded(() => (experimental ? getRadar(farm) : Promise.resolve(null)), [farm, experimental]);
  const parcel =
    optical.status === 'ready' && optical.value.farm_id === farm ? optical.value.parcels.find((p) => p.id === field) : null;
  const scene = parcel?.series.filter((s) => s.status === 'clear').sort((a, b) => b.datetime.localeCompare(a.datetime))[0];
  const sar = radar.status === 'ready' && radar.value?.farm_id === farm ? radar.value.parcels.find((p) => p.id === field) : null;
  const backscatter = sar?.series.filter((s) => s.vv_db != null).sort((a, b) => b.datetime.localeCompare(a.datetime))[0];
  return (
    <details>
      <summary>
        {t('fieldLab.layer')} · NDVI / NDWI{experimental ? ' / SAR' : ''}
      </summary>
      <div>
        {scene ? (
          <>
            <b>
              NDVI {format(scene.ndvi)} · NDWI {format(scene.ndwi)}
            </b>
            <span>
              {parcel?.provider} · {scene.datetime} ·{' '}
              {scene.clear_fraction == null ? '—' : format(100 * scene.clear_fraction) + '%'}
            </span>
          </>
        ) : (
          parcel?.missing[0]?.reason || t(optical.status === 'loading' ? 'farmMap.common.loading' : 'farmMap.common.unavailable')
        )}
        {experimental && (
          <span>
            SAR · SHADOW ·{' '}
            {backscatter
              ? backscatter.datetime + ' · ' + backscatter.vv_db + ' dB'
              : sar?.missing[0]?.reason || t('farmMap.common.unavailable')}
          </span>
        )}
      </div>
    </details>
  );
}

export function Benchmark({ farm }: { farm: Farm }) {
  const value = useBenchmark(farm.crop, farm.country);
  return (
    <div className="fv-block">
      <b>
        {farm.country} · {farm.crop}
      </b>
      {benchmarkLine(value)}
    </div>
  );
}

export function Impact({ ha }: { ha: number }) {
  const t = useT();
  const [depth, setDepth] = useState('');
  const [delta, setDelta] = useState('');
  const [price, setPrice] = useState('');
  const { water, harvest, sales } = impact(ha, depth, delta, price);
  return (
    <section className="fv-block">
      <b>
        <FarmMark name="market" size={19} />
        {t('fieldLab.impact')} · {format(ha)} ha
      </b>
      <span>{t('fieldLab.note')}</span>
      <label>
        {t('fieldLab.depth')} (mm)
        <input type="number" step="any" value={depth} onChange={(e) => setDepth(e.target.value)} />
      </label>
      <output>Δ {format(water)} m³</output>
      <label>
        {t('fieldLab.yield')} (kg/ha)
        <input type="number" step="any" value={delta} onChange={(e) => setDelta(e.target.value)} />
      </label>
      <output>Δ {format(harvest)} kg</output>
      <label>
        {t('fieldLab.price')} (MMK/kg)
        <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} />
      </label>
      <div className="fv-line">
        {t('fieldLab.gross')}
        <output>{format(sales)} MMK</output>
      </div>
    </section>
  );
}
