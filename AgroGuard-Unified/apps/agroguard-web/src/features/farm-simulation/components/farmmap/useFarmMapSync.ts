import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FarmMapEngine, Filters, MapView } from '../../lib/farmmap/engine/engineTypes.ts';
import type { LayerFlags } from '../../lib/farmmap/farmMapLayerKeys.ts';
import { loadCamera, saveCamera, saveLayers } from '../../lib/farmmap/farmMapStorage.ts';
import { browserStorage } from '../../lib/paddySettingsBoot.ts';
import type { BootStep } from './BootScreen.tsx';
import { tr } from '../../lib/i18n.ts';
import type { ToastInput } from './useToasts.ts';

interface SyncArgs {
  engine: FarmMapEngine | null;
  boot: BootStep;
  layers: LayerFlags;
  view: MapView;
  filters: Filters;
  terrain: boolean;
  cinematic: boolean;
  focus: { lat: number; lon: number } | null;
  notify: (toast: ToastInput) => void;
  picked: () => boolean;
}

const REVEAL_DELAY_MS = 650;
const FOCUS_ZOOM = 15.4;

export function useFarmMapSync({ engine, boot, layers, view, filters, terrain, cinematic, focus, notify, picked }: SyncArgs): boolean {
  const restoredFor = useRef<FarmMapEngine | null>(null);
  const pickedRef = useRef(picked);
  useLayoutEffect(() => {
    pickedRef.current = picked;
  }, [picked]);
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    if (boot !== 'ready' || !engine || restoredFor.current === engine) return undefined;
    restoredFor.current = engine;
    const map = engine.map();
    const saved = loadCamera(browserStorage());
    if (focus) {
      map.jumpTo({ center: [focus.lon, focus.lat], zoom: FOCUS_ZOOM, pitch: 0, bearing: 0 });
      notify({ tone: 'info', title: tr('farmMap.toast.backTitle'), message: tr('farmMap.toast.backBody') });
    } else if (saved && !pickedRef.current()) {
      map.jumpTo(saved);
    } else if (!pickedRef.current()) {
      engine.establishing();
    }
    const save = () => {
      const c = map.getCenter();
      saveCamera(browserStorage(), { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() });
    };
    map.on('moveend', save);
    const reveal = window.setTimeout(() => setBooted(true), REVEAL_DELAY_MS);
    return () => {
      window.clearTimeout(reveal);
      map.off('moveend', save);
    };
  }, [boot, engine, focus, notify]);

  useEffect(() => {
    if (!engine) setBooted(false);
  }, [engine]);

  useEffect(() => {
    if (!engine) return;
    engine.setLayers(layers);
    saveLayers(browserStorage(), layers);
  }, [engine, layers, boot]);

  useEffect(() => { engine?.setView(view); }, [engine, view, boot]);
  useEffect(() => { engine?.setFilters(filters); }, [engine, filters, boot]);
  useEffect(() => { engine?.setTerrain(terrain); }, [engine, terrain, boot]);
  useEffect(() => { engine?.setCinematic(cinematic); }, [engine, cinematic]);

  return booted;
}
