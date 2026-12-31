import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, LocateFixed, Map as MapIcon, MapPin, Search } from 'lucide-react';
import {
  findTownships,
  googleMapsEmbedUrl,
  googleMapsUrl,
  MYANMAR_DIVISIONS,
  nearestTownship,
  type MyanmarDivision,
  type MyanmarTownship,
} from '../lib/myanmarLocations.ts';
import { useLang } from '../lib/i18n.ts';
import type { BuyerPlace } from './farmmap/BuyerBoard.tsx';

export type BuyerOrderScale = 'family' | 'shop' | 'bulk';

const SCALES: { id: BuyerOrderScale; en: string; my: string; hintEn: string; hintMy: string }[] = [
  { id: 'family', en: 'Family / Home', my: 'မိသားစု / အိမ်သုံး', hintEn: '5 – 50 kg', hintMy: '၅ – ၅၀ ကီလို' },
  { id: 'shop', en: 'Shop / Kitchen', my: 'ဆိုင် / စားသောက်ဆိုင်', hintEn: '50 – 500 kg', hintMy: '၅၀ – ၅၀၀ ကီလို' },
  { id: 'bulk', en: 'Bulk / Company', my: 'အစုလိုက် / ကုမ္ပဏီ', hintEn: '1 – 50 t', hintMy: '၁ – ၅၀ တန်' },
];

export interface MyanmarLocationPickerProps {
  initialPlace?: BuyerPlace;
  showScale?: boolean;
  scale?: BuyerOrderScale;
  onScaleChange?: (scale: BuyerOrderScale) => void;
  confirmLabel?: string;
  onConfirm: (place: BuyerPlace) => void;
}

export const MyanmarLocationPicker: React.FC<MyanmarLocationPickerProps> = ({
  initialPlace,
  showScale = false,
  scale = 'bulk',
  onScaleChange,
  confirmLabel,
  onConfirm,
}) => {
  const my = useLang() === 'my';
  const initialMatch = useMemo(
    () =>
      initialPlace
        ? nearestTownship(initialPlace.lat, initialPlace.lon)
        : { division: MYANMAR_DIVISIONS[1], township: MYANMAR_DIVISIONS[1].townships[0] }, // Ayeyarwady -> Pathein
    [initialPlace]
  );

  const [divisionId, setDivisionId] = useState(initialMatch.division.id);
  const [townshipId, setTownshipId] = useState(initialMatch.township.id);
  const [pin, setPin] = useState<{ lat: number; lon: number; source: 'township' | 'gps' | 'manual' }>(() => ({
    lat: initialPlace?.lat ?? initialMatch.township.lat,
    lon: initialPlace?.lon ?? initialMatch.township.lon,
    source: 'township',
  }));
  const [landmark, setLandmark] = useState('');
  const [query, setQuery] = useState('');
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [showMap, setShowMap] = useState(false);

  const division: MyanmarDivision =
    MYANMAR_DIVISIONS.find((d) => d.id === divisionId) ?? MYANMAR_DIVISIONS[0];
  const township: MyanmarTownship =
    division.townships.find((t) => t.id === townshipId) ?? division.townships[0];

  const matches = useMemo(() => findTownships(query), [query]);

  const selectDivision = (nextId: string) => {
    const nextDiv = MYANMAR_DIVISIONS.find((d) => d.id === nextId) ?? MYANMAR_DIVISIONS[0];
    const firstTwp = nextDiv.townships[0];
    setDivisionId(nextDiv.id);
    setTownshipId(firstTwp.id);
    setPin({ lat: firstTwp.lat, lon: firstTwp.lon, source: 'township' });
    setGpsStatus('');
  };

  const selectTownship = (div: MyanmarDivision, twp: MyanmarTownship) => {
    setDivisionId(div.id);
    setTownshipId(twp.id);
    setPin({ lat: twp.lat, lon: twp.lon, source: 'township' });
    setQuery('');
    setGpsStatus('');
  };

  const useGps = () => {
    if (!('geolocation' in navigator)) {
      setGpsStatus(my ? 'ဤစက်တွင် GPS မရနိုင်ပါ' : 'GPS is not available on this device');
      return;
    }
    setGpsStatus(my ? 'တည်နေရာ ရှာနေသည်…' : 'Locating your pin…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const near = nearestTownship(latitude, longitude);
        setDivisionId(near.division.id);
        setTownshipId(near.township.id);
        setPin({ lat: latitude, lon: longitude, source: 'gps' });
        setGpsStatus(
          my
            ? `GPS ပင်တင်ပြီး · ${near.township.my} အနီး`
            : `GPS pinned near ${near.township.name}`
        );
      },
      () => {
        setGpsStatus(
          my
            ? 'GPS ခွင့်ပြုချက် မရပါ။ တိုင်း/ပြည်နယ်နှင့် မြို့နယ်ကို ရွေးပါ။'
            : 'GPS unavailable. Pick your Region/State and Township below.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleConfirm = (event: React.FormEvent) => {
    event.preventDefault();
    const townLabel = landmark.trim()
      ? `${township.name} (${landmark.trim()})`
      : township.name;
    onConfirm({ town: townLabel, lat: pin.lat, lon: pin.lon });
  };

  return (
    <form className="aq-loc-form" onSubmit={handleConfirm}>
      {showScale && onScaleChange ? (
        <fieldset className="aq-loc-scale">
          <legend>{my ? 'ဝယ်ယူမှု အမျိုးအစား' : 'Order size'}</legend>
          <div className="aq-loc-scale-grid">
            {SCALES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`aq-loc-scale-btn${scale === item.id ? ' is-active' : ''}`}
                aria-pressed={scale === item.id}
                onClick={() => onScaleChange(item.id)}
              >
                <strong>{my ? item.my : item.en}</strong>
                <span>{my ? item.hintMy : item.hintEn}</span>
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className="aq-loc-search-wrap">
        <label htmlFor="aq-loc-search">
          {my ? 'မြို့နယ် သို့မဟုတ် တိုင်း/ပြည်နယ် ရှာရန်' : 'Search Myanmar township or region'}
        </label>
        <div className="aq-loc-search-box">
          <Search size={16} aria-hidden="true" />
          <input
            id="aq-loc-search"
            type="search"
            className="ops-input"
            value={query}
            placeholder={my ? 'ဥပမာ - ပုသိမ်၊ မှော်ဘီ၊ မန္တလေး…' : 'e.g. Pathein, Hmawbi, Mandalay, Aungban…'}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {matches.length > 0 ? (
          <ul className="aq-loc-results" role="listbox" aria-label={my ? 'ရှာတွေ့သော မြို့နယ်များ' : 'Matching townships'}>
            {matches.map(({ division: d, township: t }) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="aq-loc-result-btn"
                  onClick={() => selectTownship(d, t)}
                >
                  <MapPin size={15} aria-hidden="true" />
                  <span>
                    <strong>{my ? t.my : t.name}</strong>
                    <small>{my ? d.my : d.name}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="aq-loc-selects">
        <label>
          {my ? 'တိုင်းဒေသကြီး / ပြည်နယ်' : 'State / Region / Division'}
          <select
            className="aq-fm-select"
            name="division"
            value={division.id}
            onChange={(e) => selectDivision(e.target.value)}
          >
            {MYANMAR_DIVISIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {my ? `${d.my} (${d.name})` : d.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          {my ? 'မြို့နယ်' : 'Township'}
          <select
            className="aq-fm-select"
            name="township"
            value={township.id}
            onChange={(e) => {
              const found = division.townships.find((t) => t.id === e.target.value);
              if (found) selectTownship(division, found);
            }}
          >
            {division.townships.map((t) => (
              <option key={t.id} value={t.id}>
                {my ? `${t.my} (${t.name})` : t.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="aq-loc-pin-card">
        <div className="aq-loc-pin-head">
          <span className="aq-loc-pin-dot" aria-hidden="true">
            <MapPin size={16} />
          </span>
          <div className="aq-loc-pin-text">
            <strong>{my ? township.my : township.name}</strong>
            <span>
              {my ? division.my : division.name} ·{' '}
              {pin.source === 'gps'
                ? my
                  ? 'GPS တည်နေရာ'
                  : 'GPS pin'
                : my
                  ? 'မြို့နယ်ဗဟိုပင်'
                  : 'Township pin'}
            </span>
          </div>
        </div>

        <div className="aq-loc-pin-actions">
          <button type="button" className="ops-btn" onClick={useGps}>
            <LocateFixed size={15} aria-hidden="true" />
            {my ? 'လက်ရှိ GPS သုံးရန်' : 'Use my GPS'}
          </button>
        </div>

        {gpsStatus ? (
          <p className="aq-loc-gps-status" role="status">
            {gpsStatus}
          </p>
        ) : null}

      </div>

      <details className="aq-loc-more">
        <summary>{my ? 'နောက်ထပ် ရွေးချယ်စရာများ' : 'More options'}</summary>
      <label>
        {my ? 'ရပ်ကွက် / ဈေး / ဂိုဒေါင် (ရွေးချယ်ထည့်နိုင်သည်)' : 'Market, ward, or mill landmark (optional)'}
        <input
          className="ops-input"
          name="landmark"
          value={landmark}
          maxLength={60}
          placeholder={my ? 'ဥပမာ - ဘုရင့်နောင်ပွဲရုံ / ဆန်စက်အနီး' : 'e.g. Bayintnaung market, rice mill gate'}
          onChange={(e) => setLandmark(e.target.value)}
        />
      </label>
        <div className="aq-loc-pin-actions">
          <button type="button" className="ops-btn" onClick={() => setShowMap((v) => !v)}>
            <MapIcon size={15} aria-hidden="true" />
            {showMap
              ? my
                ? 'မြေပုံပိတ်ရန်'
                : 'Hide Google Map'
              : my
                ? 'Google Maps ကြည့်ရန်'
                : 'Preview Google Map'}
          </button>
          <a
            className="ops-btn aq-loc-ext"
            href={googleMapsUrl(pin.lat, pin.lon)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={14} aria-hidden="true" />
            {my ? 'Google Maps ဖွင့်ရန်' : 'Open Google Maps'}
          </a>
        </div>
        {showMap ? (
          <div className="aq-loc-map-frame">
            <iframe
              title={my ? `${township.my} Google Maps တည်နေရာ` : `${township.name} on Google Maps`}
              src={googleMapsEmbedUrl(pin.lat, pin.lon)}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        ) : null}
      </details>

      <button type="submit" className="ops-btn is-primary aq-loc-confirm">
        <Check size={17} aria-hidden="true" />
        {confirmLabel ?? (my ? 'တည်နေရာအတည်ပြုပြီး ကုန်ပစ္စည်းရှာရန်' : 'Confirm location & find supply')}
      </button>
    </form>
  );
};
