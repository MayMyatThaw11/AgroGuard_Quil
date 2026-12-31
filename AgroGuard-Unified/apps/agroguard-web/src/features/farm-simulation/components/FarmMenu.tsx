import { useRef } from 'react';
import { Download, FileCode, Globe2, MapPinned, Moon, Play, Search, Square, Sun } from 'lucide-react';
import type { FarmPlace } from '../lib/farmIdentity.ts';
import { useLang } from '../lib/i18n.ts';
import { farmHref } from '../lib/onboardFiles.ts';
import type { FarmList } from '../lib/useFarmList.ts';
import type { AseanPreset } from '../types';

interface FarmMenuProps {
  place: FarmPlace;
  farmList: FarmList;
  presets: AseanPreset[];
  activePreset: AseanPreset;
  onSelectPreset: (preset: AseanPreset) => void;
  isSimulating: boolean;
  runPending: boolean;
  confirmFarmSwitch: () => boolean;
  onRunScenario: () => void;
  onOpenCommandPalette: () => void;
  onExportSnapshot: () => void;
  onExportGeoJSON?: () => void;
  onExportAgriScript: () => void;
  isSplitView: boolean;
  onToggleSplit: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  outputDrawerOpen: boolean;
  onToggleOutputDrawer: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onBringFarm: () => void;
}

export function FarmMenu(props: FarmMenuProps) {
  const { place, farmList, presets, activePreset, isSimulating, runPending, theme } = props;
  const my = useLang() === 'my';
  const menu = useRef<HTMLDialogElement>(null);
  const { farms, status, reload } = farmList;
  const listed = farms.some((farm) => farm.farm_id === place.farmId);
  const named = place.label ? `${place.label} (${place.farmId})` : place.farmId;
  const target = [named, place.parcelId].filter(Boolean).join(' / ');
  const pick = (run: () => void) => () => {
    menu.current?.close();
    run();
  };
  const shown = (on: boolean) => (on ? (my ? 'ပြထားသည်' : 'On') : my ? 'ဝှက်ထားသည်' : 'Off');

  return (
    <>
      <button type="button" className="aq-rail-item" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>
        <MapPinned size={22} aria-hidden="true" />
        <span>{my ? 'လယ်ယာနှင့် ဖိုင်' : 'Farm & files'}</span>
      </button>
      <dialog ref={menu} className="aq-account aq-farm-menu" aria-labelledby="aq-farm-menu-title">
        <h2 id="aq-farm-menu-title">{my ? 'လယ်ယာနှင့် ဖိုင်များ' : 'Farm and files'}</h2>
        <label>
          {my ? 'လယ်ယာ' : 'Farm'}
          <select
            aria-busy={status === 'loading'}
            data-farm={place.farmId}
            data-parcel={place.parcelId ?? ''}
            value={place.farmId}
            onChange={(event) => {
              if (!props.confirmFarmSwitch()) return;
              const { pathname, search, hash } = window.location;
              window.location.assign(`${pathname}${farmHref(search, event.target.value)}${hash}`);
            }}
          >
            {!listed && (
              <option value={place.farmId}>
                {place.kind === 'example' ? (my ? 'နမူနာ · ' : 'Example · ') : ''}
                {named}
              </option>
            )}
            {status === 'loading' && <option disabled value="">{my ? 'လယ်ယာများ ဖွင့်နေသည်…' : 'Loading farms…'}</option>}
            {status === 'error' && <option disabled value="">{my ? 'လယ်ယာစာရင်း မရနိုင်ပါ' : 'Farm list unavailable'}</option>}
            {farms.map((farm) => (
              <option key={farm.farm_id} value={farm.farm_id}>
                {farm.name ? `${farm.name} (${farm.farm_id})` : farm.farm_id}
              </option>
            ))}
          </select>
        </label>
        {status === 'error' && (
          <button type="button" onClick={reload}>{my ? 'လယ်ယာစာရင်း ထပ်ဖွင့်ရန်' : 'Retry farm list'}</button>
        )}
        <button type="button" onClick={pick(props.onBringFarm)}>
          <Globe2 size={18} aria-hidden="true" />
          {my ? 'သင့်လယ်ယာ ထည့်ရန်…' : 'Bring your farm or import land…'}
        </button>
        {presets.length > 0 && (
          <label>
            {my ? 'နမူနာ ပုံစံ' : 'Example template'}
            <select value={activePreset.id} onChange={(event) => {
              const preset = presets.find((row) => row.id === event.target.value);
              if (preset) props.onSelectPreset(preset);
            }}>
              {presets.map((row) => <option key={row.id} value={row.id}>{row.country} · {row.crop} ({row.region})</option>)}
            </select>
          </label>
        )}

        <h3>{my ? 'ဖိုင် သိမ်းရန်' : 'Save files'}</h3>
        <p data-export-target>
          {my ? 'ထုတ်ယူမည့် လယ်ယာ · ' : 'Exporting · '}{target}
          {!props.onExportGeoJSON && <span>{my ? 'နယ်နိမိတ် ထုတ်ယူရန် လယ်ကွက်တစ်ခု ရွေးပါ။' : 'Open a field in a workspace to export its boundary.'}</span>}
        </p>
        <button type="button" onClick={pick(props.onExportSnapshot)}>
          <Download size={18} aria-hidden="true" />
          {my ? 'လုပ်ငန်းခွင်မှတ်တမ်း သိမ်းရန်' : 'Download Workspace Snapshot'}
        </button>
        {props.onExportGeoJSON && (
          <button type="button" onClick={pick(props.onExportGeoJSON)}>
            <Globe2 size={18} aria-hidden="true" />
            {my ? 'လယ်ကွက်နယ်နိမိတ် ထုတ်ယူရန် (GeoJSON)' : 'Export Parcel GeoJSON'}
          </button>
        )}
        <button type="button" onClick={pick(props.onExportAgriScript)}>
          <FileCode size={18} aria-hidden="true" />
          {my ? 'တည်းဖြတ်မူကြမ်း (နမူနာ) သိမ်းရန်' : 'Save editor draft (example, not this farm)'}
        </button>

        <details>
          <summary>{my ? 'နောက်ထပ် ရွေးချယ်စရာများ' : 'More options'}</summary>
          <button type="button" aria-label="Search or run a command" onClick={pick(props.onOpenCommandPalette)}>
            <Search size={18} aria-hidden="true" />
            {my ? 'ရှာရန် သို့မဟုတ် အမိန့်ပေးရန်' : 'Search or run a command'}
            <kbd>Ctrl K</kbd>
          </button>
          <button type="button" onClick={pick(props.onRunScenario)} disabled={runPending} aria-busy={runPending}>
            {isSimulating ? <Square size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {isSimulating ? (my ? 'ခေတ္တရပ်' : 'Pause replay') : runPending ? (my ? 'စောင့်ပါ' : 'Starting…') : my ? 'နမူနာဖွင့်ရန်' : 'Run example'}
          </button>
          <button type="button" onClick={pick(props.onToggleInspector)}>
            {my ? 'အသေးစိတ်ဘောင်' : 'Details panel'}<small>{shown(props.inspectorOpen)}</small>
          </button>
          <button type="button" onClick={pick(props.onToggleOutputDrawer)}>
            {my ? 'စစ်ဆေးချက်ဘောင်' : 'Checks panel'}<small>{shown(props.outputDrawerOpen)}</small>
          </button>
          <button type="button" onClick={pick(props.onToggleSplit)}>
            {my ? 'မူကြမ်းနှင့် မြေပုံ ခွဲပြရန်' : 'Draft and map side by side'}<small>{shown(props.isSplitView)}</small>
          </button>
          <button type="button" onClick={props.onToggleTheme}>
            {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            {my ? 'အလင်း / အမှောင်' : 'Light or dark'}
            <small>{theme === 'dark' ? (my ? 'အမှောင်' : 'Dark') : my ? 'အလင်း' : 'Light'}</small>
          </button>
        </details>
        <form method="dialog">
          <button className="wb-button">{my ? 'ပိတ်ပါ' : 'Close'}</button>
        </form>
      </dialog>
    </>
  );
}
