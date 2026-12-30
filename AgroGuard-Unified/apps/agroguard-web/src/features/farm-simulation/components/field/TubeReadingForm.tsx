import React, { useState } from 'react';
import { Camera, Droplets } from 'lucide-react';
import type { QueuedItem } from '../../lib/fieldQueue.ts';
import { newId } from '../../lib/useFieldQueue.ts';
import { photoToBase64 } from '../../lib/photo.ts';
import { useLang, useT } from '../../lib/i18n.ts';

interface TubeReadingFormProps {
  deviceId: string;
  label: string;
  reporter: string;
  onQueue: (item: QueuedItem) => Promise<boolean>;
  readOnly?: boolean;
}

export const TubeReadingForm: React.FC<TubeReadingFormProps> = ({
  deviceId,
  label,
  reporter,
  onQueue,
  readOnly = false,
}) => {
  const t = useT();
  const my = useLang() === 'my';
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [depth, setDepth] = useState('');
  const [wind, setWind] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const pickPhoto = async (file: File | undefined) => {
    setPhotoError(null);
    if (!file) return setPhoto(null);
    setBusy(true);
    try {
      setPhoto(await photoToBase64(file));
    } catch {
      setPhoto(null);
      setPhotoError(t('tube.photoError'));
    } finally {
      setBusy(false);
    }
  };
  const depthValue = Number(depth);
  const windValue = Number(wind);
  const depthOk = depth.trim() !== '' && Number.isFinite(depthValue) && depthValue >= -40 && depthValue <= 30;
  const windOk = wind.trim() === '' || (Number.isFinite(windValue) && windValue >= 0 && windValue <= 60);
  const ready = depthOk && windOk && reporter.trim().length > 0 && !readOnly && !busy && !photoError;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready) return;
    const values: Record<string, number> = { water_depth_cm: depthValue };
    if (wind.trim() !== '') values.wind_ms = windValue;
    const observedAt = new Date().toISOString();
    const form = event.currentTarget;
    setBusy(true);
    setNote(null);
    const saved = await onQueue({
      id: newId(),
      kind: 'reading',
      queuedAt: observedAt,
      body: {
        device_id: deviceId,
        observed_at: observedAt,
        values,
        reporter: reporter.trim(),
        ...(photo ? { photo_base64: photo } : {}),
      },
    });
    setBusy(false);
    setFailed(!saved);
    if (!saved) return;
    form.reset();
    setNote(
      t(photo ? 'tube.savedPhoto' : 'tube.saved', { cm: depthValue, time: new Date(observedAt).toLocaleTimeString() }) +
        (photo
          ? my
            ? ' · ဖုန်းတွင် (ဓာတ်ပုံပို့ရန်ကျန်)'
            : ' · on this device (photo pending upload)'
          : my
            ? ' · ဖုန်းတွင်'
            : ' · on this device')
    );
    setDepth('');
    setWind('');
    setPhoto(null);
  };

  return (
    <form className="space-y-2" onSubmit={submit} aria-label={t('tube.form', { label })}>
      <fieldset disabled={busy} className="min-w-0 space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col justify-between text-[13px] text-(--ops-ink-2)">
            {t('tube.depth')}
            <input
              className="ops-input mt-1 tabular-nums"
              type="number"
              inputMode="decimal"
              step="0.5"
              min={-40}
              max={30}
              required
              value={depth}
              aria-invalid={depth !== '' && !depthOk}
              onChange={(e) => setDepth(e.target.value)}
            />
          </label>
          <label className="flex flex-col justify-between text-[13px] text-(--ops-ink-2)">
            {t('tube.wind')}
            <input
              className="ops-input mt-1 tabular-nums"
              type="number"
              inputMode="decimal"
              step="0.1"
              min={0}
              max={60}
              value={wind}
              aria-invalid={!windOk}
              onChange={(e) => setWind(e.target.value)}
            />
          </label>
        </div>
        <p className="text-[13px] text-(--ops-ink-2) tabular-nums">
          {my
            ? 'မြေမျက်နှာပြင်တွင် 0 cm၊ မြေပြင်အောက် 5 cm ဆိုလျှင် −5၊ မြေပြင်အထက် 5 cm ဆိုလျှင် 5 ထည့်ပါ။'
            : 'Enter 0 at soil level, −5 for 5 cm below the soil, or 5 for 5 cm above it.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {depthOk && depthValue !== 0 && (
            <button type="button" className="ops-btn" onClick={() => setDepth(String(-depthValue))}>
              {depthValue > 0
                ? my
                  ? `မြေပြင်အောက်လား။ −${depthValue} cm သုံးရန်`
                  : `Below the soil? Use −${depthValue} cm`
                : my
                  ? `မြေပြင်အထက်လား။ ${-depthValue} cm သုံးရန်`
                  : `Above the soil? Use ${-depthValue} cm`}
            </button>
          )}
          <label className="field-photo ops-btn">
            <Camera className="w-4 h-4" aria-hidden />
            {photo
              ? my
                ? 'ဓာတ်ပုံထည့်ပြီး'
                : 'Photo added'
              : my
                ? 'ဓာတ်ပုံထည့်ရန်'
                : 'Add photo'}
            <input
              className="sr-only"
              aria-label={t('tube.photo')}
              type="file"
              accept="image/jpeg,image/png"
              capture="environment"
              onChange={(e) => void pickPhoto(e.target.files?.[0])}
            />
          </label>
          {(photo || photoError) && (
            <button
              type="button"
              className="ops-btn"
              onClick={(e) => {
                const input = e.currentTarget.form?.querySelector<HTMLInputElement>('input[type=file]');
                if (input) input.value = '';
                setPhoto(null);
                setPhotoError(null);
              }}
            >
              {my ? 'ဓာတ်ပုံဖယ်ရန်' : 'Remove photo'}
            </button>
          )}
        </div>
        {photoError && (
          <p className="text-[13px] text-(--ops-red)" role="alert">
            {photoError}
          </p>
        )}
        <p className="text-[12px] text-(--ops-ink-3) tabular-nums">
          <span className="block wrap-anywhere">{my ? 'ကိရိယာ' : 'Gauge'} {deviceId}</span>
          {reporter.trim() ? '' : ` ${t('tube.nameFirst')}`}
        </p>
        <button type="submit" className="ops-btn is-primary w-full" disabled={!ready}>
          <Droplets className="w-3.5 h-3.5" /> {readOnly ? t('prop.signIn') : t('tube.log')}
        </button>
      </fieldset>
      {failed && (
        <p role="alert" className="text-sm text-(--ops-red)">
          {my
            ? 'မသိမ်းရသေးပါ။ နေရာလွတ် စစ်ပြီး ထပ်ကြိုးစားပါ။'
            : 'Not saved. Your entry is still here. Check storage and retry.'}
        </p>
      )}
      {note && (
        <p className="text-[13px] text-(--ops-green-deep) tabular-nums" role="status">
          {note}
        </p>
      )}
    </form>
  );
};
