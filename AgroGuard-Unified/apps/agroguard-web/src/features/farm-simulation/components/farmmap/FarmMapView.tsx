import 'maplibre-gl/dist/maplibre-gl.css';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Marker } from 'maplibre-gl';
import { PenLine, X } from 'lucide-react';
import { isPhone } from '../../lib/farmmap/engine/camera.ts';
import type { Filters, MapView, PickTarget } from '../../lib/farmmap/engine/engineTypes.ts';
import { getFarmMap } from '../../lib/farmmap/farmMapData.ts';
import type { LayerKey } from '../../lib/farmmap/farmMapLayerKeys.ts';
import { loadLayers } from '../../lib/farmmap/farmMapStorage.ts';
import type { SearchResult } from '../../lib/farmmap/farmMapViewTypes.ts';
import { browserStorage } from '../../lib/paddySettingsBoot.ts';
import { statusLabel } from '../../lib/farmmap/farmMapText.ts';
import { useLang, useT } from '../../lib/i18n.ts';
import { activeSession } from '../../lib/session.ts';
import { applyPanelToggle, type PanelState, type PanelToggle } from '../../lib/panelShortcuts.ts';
import { usePanelShortcuts } from '../../lib/usePanelShortcuts.ts';
import { AqPanel, AqReopen } from '../aq/aqLayout.tsx';
import { AqButton } from '../aq/aqPrimitives.tsx';
import { TechniqueFit } from '../site/TechniqueFit.tsx';
import { BootScreen } from './BootScreen.tsx';
import { DetailSection } from './detailParts.tsx';
import { FarmDetail } from './FarmDetail.tsx';
import { FarmMapLayerPanel, type PanelTab } from './FarmMapLayerPanel.tsx';
import { FarmMapToasts } from './FarmMapToasts.tsx';
import { FarmMapTopBar } from './FarmMapTopBar.tsx';
import { FarmerTopBar } from './FarmerTopBar.tsx';
import { TodayCard } from './TodayCard.tsx';
import { motionAllowed } from '../../lib/farmmap/today.ts';
import { FarmSelectionBar } from './FarmSelectionBar.tsx';
import { GuideHud } from './GuideHud.tsx';
import { HoverTip } from './HoverTip.tsx';
import { KeysDialog } from './KeysDialog.tsx';
import { MapControls } from './MapControls.tsx';
import { Minimap } from './Minimap.tsx';
import './HarvestWatch.css';
import { OfflineBanner } from './OfflineBanner.tsx';
import { DivisionDetail, FarmlandLegend, useTowns } from './MyanmarFarmland.tsx';
import { RiverDetail, useRivers } from './RiverWatch.tsx';
import { FarmsRollup, OverviewPanel } from './OverviewPanel.tsx';
import { OwnFarmDetail } from './OwnFarmDetail.tsx';
import { TraceDetail } from './TraceDetail.tsx';
import { useOwnFarms } from './useOwnFarms.ts';
import { useTrace } from './useTrace.ts';
import { farmCentroid, ownFarmsNotice } from '../../lib/farmmap/ownFarms.ts';
import { TRACE_MIN_ZOOM } from '../../lib/farmmap/trace.ts';
import { AqSectionLabel } from '../aq/aqLayout.tsx';
import { PoiDetail } from './PoiDetail.tsx';
import { DeliversTo, SiteDetail, SitesUpload } from './SiteDetail.tsx';
import { useSites } from './useSites.ts';
import { SeasonTimeline } from './SeasonTimeline.tsx';
import { PhotoLocate } from './PhotoLocate.tsx';
import { FarmView } from '../fieldsim/FarmView.tsx';
import { captureOmt } from '../../lib/farmview/captureOmt.ts';
import { fromExample, fromOwn, mainField, inAsean, type FarmTarget } from '../../lib/farmview/farmTarget.ts';
import { useDocumentTheme } from '../../lib/useDocumentTheme.ts';
import { seasonViewFor, type Playback, type TintVar } from '../../lib/farmmap/seasonPlayback.ts';
import type { SeasonReplay } from '../../lib/api.ts';
import { RoutePanel } from './RoutePanel.tsx';
import { StatusStrip } from './StatusStrip.tsx';
import { useFarmMapEngine } from './useFarmMapEngine.ts';
import { useSurroundings } from './useSurroundings.ts';
import { useFarmMapKeys } from './useFarmMapKeys.ts';
import { useFarmMapPick } from './useFarmMapPick.ts';
import { useFarmMapSync } from './useFarmMapSync.ts';
import { useRoutePlanner, type Selection } from './useRoutePlanner.ts';
import { useUiMode } from './useUiMode.ts';
import { MarketPanel } from './MarketPanel.tsx';
import { RingDetail } from './RingDetail.tsx';
import { LEVEL_KEY } from './TownOutlook.tsx';
import { balanceFeatures, getTownsBalance, type TownBalance } from '../../lib/farmmap/marketBalance.ts';
import { loadActiveProducer, myProducers } from '../../lib/farmmap/producers.ts';
import { produceForCrop, type Produce } from '../../lib/farmmap/market.ts';
import { type BuyerPlace } from './BuyerBoard.tsx';
import { BuyerMapShell } from './BuyerMapShell.tsx';
import type { Farm } from '../../lib/farmmap/farmMapTypes.ts';
import { marketAccess } from '../../lib/farmmap/marketAccess.ts';
import { markFarm, type FarmBookmark, type FarmPlace } from '../../lib/farmIdentity.ts';
import { useMarketAccess } from './useMarketAccess.ts';
import { MarketAccessNote } from './MarketAccessNote.tsx';
import { useToasts } from './useToasts.ts';
import { useViewCounts } from './useViewCounts.ts';

const HarvestWatch = React.lazy(() => import('./HarvestWatch.tsx'));

interface FarmMapViewProps {
  bookmark?: React.RefObject<FarmBookmark | null>;
  onOpenFleet: () => void;
  onOpenOps: (farmId: string) => void;
  focus?: { lat: number; lon: number } | null;
  onPlace?: (place: FarmPlace | null) => void;
  notice?: React.ReactNode;
}

const RIGHT_WIDTH = 360;
const BUYER_WIDTH = 620;
const NO_FILTERS: Filters = { crops: null, status: null, organic: false };
const OFFICE_ANCHOR = 'T0';
const SPOT_DECIMALS = 4;

interface Spot {
  lat: number;
  lon: number;
}

const spotAt = (lat: number, lon: number): Spot => ({ lat: Number(lat.toFixed(SPOT_DECIMALS)), lon: Number(lon.toFixed(SPOT_DECIMALS)) });

export const FarmMapView: React.FC<FarmMapViewProps> = ({ onOpenFleet, onOpenOps, focus = null, bookmark, onPlace, notice }) => {
  const restore = useRef(bookmark?.current);
  const t = useT();
  const my = useLang() === 'my';
  const data = useMemo(getFarmMap, []);
  const mapRef = useRef<HTMLDivElement>(null);
  const fogRef = useRef<HTMLCanvasElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const meRef = useRef<Marker | null>(null);
  const errors = useRef(0);
  const selectionRef = useRef<Selection | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [season, setSeason] = useState<{ farmId: string; parcelId: string; run: SeasonReplay; year: number; engine: string; tint: TintVar } | null>(null);
  const [playback, setPlayback] = useState<Playback>({ day: 0, playing: false, speed: 4, carry: 0 });
  const [farmView, setFarmView] = useState<FarmTarget | null>(null);
  const [mini,setMini] = useState(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const savedCamera = useRef<{ center: [number, number]; zoom: number; bearing: number; pitch: number } | null>(null);
  const [layers, setLayers] = useState(() => loadLayers(browserStorage()));
  const [view, setView] = useState<MapView>('map');
  const [terrain, setTerrain] = useState(false);
  const [cinematic, setCinematic] = useState(true);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [division, setDivision] = useState<string | null>(null);
  const openDetails = useCallback(() => setPanels((p) => ({ left: p.left && window.matchMedia('(min-width: 1024px)').matches, right: true })), []);
  const openDivision = useCallback((id: string | null) => {
    setDivision(id);
    if (id) openDetails();
  }, [openDetails]);
  const [panels, setPanels] = useState<PanelState>(() => ({ left: !isPhone(), right: false }));
  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const resize = () => setPanels(p => ({ left: !media.matches && !p.right, right: p.right }));
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  const [offline, setOffline] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [tracing, setTracing] = useState(false);
  const toasts = useToasts();
  const { push } = toasts;

  useLayoutEffect(() => {
    selectionRef.current = selection;
  }, [selection]);
  const ownPicked = selection?.kind === 'own' ? selection.id : null;
  useEffect(() => {
    if (ownPicked) setView('sat');
  }, [ownPicked]);
  const pickRef = useRef<(target: PickTarget | null, fromMap: boolean) => void>(() => undefined);
  const openRef = useRef<(target: PickTarget | null) => void>(() => undefined);

  const [ringTown, setRingTown] = useState<string | null>(null);
  const [balanceProduce, setBalanceProduce] = useState<Produce>('tomato');
  const { engine, boot, bootFail, stats, hover } = useFarmMapEngine(mapRef, fogRef, {
    onBalance: (town) => setRingTown(town),
    onDivision: (id) => {
      if (!tracing) openDivision(id);
    },
    onSelect: (target) => {
      setRingTown(null);
      pickRef.current(target, true);
      openRef.current(target);
    },
    onChunkError: (key) => {
      errors.current += 1;
      push({
        key: 'chunk-error',
        tone: 'warning',
        title: errors.current > 1 ? t('farmMap.toast.regionsFailed', { n: errors.current }) : t('farmMap.toast.regionFailed'),
        message: t('farmMap.toast.cellFailed', { cell: `${key.replace(':', '° N, ')}° E` }),
        action: [t('farmMap.common.retry'), () => { errors.current = 0; engine?.retryAll(); }],
        ms: 7000,
      });
    },
    onCanalError: () => push({
      key: 'canal-error',
      tone: 'warning',
      title: t('farmMap.toast.canalsFailed'),
      action: [t('farmMap.common.retry'), () => engine?.loadCanals()],
      ms: 7000,
    }),
  });
  useEffect(() => {
    engine?.showDivision(division);
  }, [engine, division]);
  const theme = useDocumentTheme();
  useEffect(() => {
    engine?.setTheme(theme === 'dark');
  }, [engine, theme]);

  const guideLayout = useCallback((active: boolean) => setPanels({ left: !active && !isPhone(), right: true }), []);
  const ui = useUiMode();
  const market = useMarketAccess();
  const marketOn = market === 'on';
  const buyerShown = ui.shown === 'buyer';
  const [marketFarm, setMarketFarm] = useState<Farm | null>(null);
  const [balanceRows, setBalanceRows] = useState<TownBalance[] | null>(null);
  useEffect(() => void marketAccess.refresh(), []);
  useEffect(() => {
    if (buyerShown) setPanels((p) => ({ left: p.left && !isPhone(), right: true }));
  }, [buyerShown]);
  useEffect(() => {
    if (!marketOn) return undefined;
    const ac = new AbortController();
    myProducers().then((rows) => {
      if (ac.signal.aborted) return;
      const id = loadActiveProducer(browserStorage());
      const mine = rows.find((p) => p.id === id) ?? (rows.length === 1 ? rows[0] : null);
      if (mine?.crops[0]) setBalanceProduce(mine.crops[0].produce);
    }, () => undefined);
    return () => {
      ac.abort();
    };
  }, [marketOn]);
  useEffect(() => {
    if (!marketOn) {
      setBalanceRows(null);
      return undefined;
    }
    const ac = new AbortController();
    const on = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
    getTownsBalance(balanceProduce, on).then(
      (rows) => {
        if (!ac.signal.aborted) setBalanceRows(rows);
      },
      () => {
        if (!ac.signal.aborted) setBalanceRows([]);
      },
    );
    return () => {
      ac.abort();
    };
  }, [marketOn, balanceProduce]);
  useEffect(() => {
    if (!engine || !marketOn || !balanceRows) return;
    engine.setBalance(balanceFeatures(balanceRows, (level) => t(LEVEL_KEY[level])));
  }, [engine, marketOn, balanceRows, t]);
  const planner = useRoutePlanner({ engine, selection, onRestore: setSelection, onFocusRight: guideLayout, toast: push });
  const { route, guide } = planner;
  const routeOpen = Boolean(route);
  useEffect(() => {
    if (routeOpen || marketFarm || ringTown) setPanels({ left: false, right: true });
  }, [routeOpen, marketFarm, ringTown]);

  const [layerTab, setLayerTab] = useState<PanelTab>('layers');
  const own = useOwnFarms(engine);
  const ownFarms = own.farms;
  const yours = useMemo(() => ownFarms.filter((f) => !f.seed), [ownFarms]);
  const demos = useMemo(() => ownFarms.filter((f) => f.seed), [ownFarms]);
  const ownCentre = useCallback((farmId: string) => {
    const found = ownFarms.find((f) => f.id === farmId);
    return found ? farmCentroid(found.spec) : null;
  }, [ownFarms]);
  const millSites = useSites(engine);
  useEffect(() => {
    engine?.setSeasonView(season ? seasonViewFor(season.run, season.year, season.engine, playback.day, season.tint, `${season.farmId}|${season.parcelId}`) : null);
  }, [engine, season, playback.day]);
  const siteCentre = useCallback((siteId: string) => {
    const found = millSites.sites.find((s) => s.id === siteId);
    return found ? { lat: found.centroid[0], lon: found.centroid[1] } : null;
  }, [millSites.sites]);
  const openView = useCallback(
    (target: FarmTarget | null) => {
      if (!engine || !target) return;
      if (!inAsean(target.centre)) {
        push({ tone: 'info', title: t('farmMap.farmView.title'), message: t('farmMap.farmView.outside') });
        return;
      }
      if (!savedCamera.current || mini) {
        returnFocus.current = document.activeElement as HTMLElement | null;
        const map = engine.map();
        const centre = map.getCenter();
        savedCamera.current = { center: [centre.lng, centre.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
      }
      setMini(false);
      setSeason(s=>s && target.kind==='own' && s.farmId===target.id && s.parcelId===mainField(target)?.id ? s : null);
      restore.current = null;
      setFarmView(target);
    },
    [engine, push, t, mini],
  );
  const capture = useCallback(
    (centre: { lat: number; lon: number }) => (engine ? captureOmt(engine.map(), centre) : Promise.resolve({ features: [], partial: true })),
    [engine],
  );
  const closeView = useCallback(() => {
    setFarmView(null);
    setMini(false);
    requestAnimationFrame(()=> {
      const previous=returnFocus.current;
      if(previous?.isConnected && previous!==document.body) previous.focus({preventScroll:true});
      else searchRef.current?.focus({preventScroll:true});
    });
    const saved = savedCamera.current;
    savedCamera.current = null;
    if (saved && engine && !mini) engine.map().jumpTo(saved);
  }, [engine, mini]);
  const openOwn = useCallback(
    (farmId: string, parcelId: string | null) => {
      const found = ownFarms.find((f) => f.id === farmId);
      if (found) {
        const target = fromOwn(found.id, found.spec, parcelId);
        if (target) openView({ ...target, contract: found.sha256 });
      }
    },
    [ownFarms, openView],
  );
  const openTarget = useCallback(
    (target: PickTarget | null) => {
      if (tracing || route || !target || (farmView && !mini)) return;
      if (target.kind === 'farm') openView(fromExample(data.farmById[target.id], target.field ?? null));
      else if (target.kind === 'own') openOwn(target.farm, target.parcel ?? null);
    },
    [tracing, route, farmView, mini, openView, data.farmById, openOwn],
  );
  useLayoutEffect(() => {
    openRef.current = openTarget;
  }, [openTarget]);
  const pickTarget = useFarmMapPick({ engine, selectionRef, onSelection: setSelection, onDismissRoute: planner.dismiss, ownCentre, siteCentre });
  const pick = useCallback(
    (target: PickTarget | null, fromMap = false) => {
      setSpot(null);
      setMarketFarm(null);
      setDivision(null);
      if (target && target.kind !== 'farm' && target.kind !== 'own') {
        setPanels(p => ({ left: p.left && !isPhone(), right: true }));
      }
      pickTarget(target, fromMap);
    },
    [pickTarget],
  );

  const checkLand = useCallback(() => {
    if (!engine) return;
    const centre = engine.map().getCenter();
    pick(null);
    planner.dismiss();
    setSpot(spotAt(centre.lat, centre.lng));
    setPanels(p => ({ left: p.left && !isPhone(), right: true }));
  }, [engine, pick, planner]);

  const trace = useTrace(engine, tracing);
  const startTrace = useCallback(() => {
    pick(null);
    planner.dismiss();
    trace.clear();
    setView('sat');
    setPanels({ left: false, right: true });
    setTracing(true);
  }, [pick, planner, trace.clear]);
  const stopTrace = useCallback(() => {
    setTracing(false);
    trace.clear();
  }, [trace.clear]);

  useLayoutEffect(() => {
    pickRef.current = tracing ? () => undefined : pick;
  }, [pick, tracing]);

  const pickSearch = (result: SearchResult) => {
    if (result.kind === 'farm') {
      pick({ kind: 'farm', id: result.id });
      openRef.current({ kind: 'farm', id: result.id });
    }
    else if (result.kind === 'place') pick({ kind: 'place', id: result.id });
    else if (result.kind === 'coord') {
      pick({ kind: 'coord', lat: result.lat, lon: result.lon });
      setSpot(spotAt(result.lat, result.lon));
    }
    else pick({ kind: 'poi', id: result.id });
  };

  const hasPicked = useCallback(() => selectionRef.current !== null, []);
  const booted = useFarmMapSync({ engine, boot, layers, view, filters, terrain, cinematic, focus, notify: push, picked: hasPicked });
  const towns = useTowns(booted ? engine : null);
  const rivers = useRivers(booted ? engine : null);
  const showFloods = (on: boolean) => {
    rivers.setOn(on);
    if (on) openDetails();
  };

  useEffect(() => {
    const saved = restore.current;
    if (!booted || !engine || !saved) return;
    if (saved.kind === 'own' && (!own.loaded || own.offline(saved.id))) return;
    restore.current = null;
    if (selectionRef.current || tracing || route) return;
    if (bookmark) bookmark.current = null;
    onPlace?.(null);
    if (saved.kind === 'example') {
      const example = data.farmById[saved.id];
      if (!example) return;
      const target = fromExample(example, saved.field);
      if (!target.fields.some(f => f.id === saved.field)) return;
      pick({ kind: 'farm', id: saved.id, field: saved.field }, true);
      if (saved.open) openView(target);
    } else {
      const live = ownFarms.find(f => f.id === saved.id && f.sha256 === saved.contract);
      if (!live || (saved.field && !live.spec.parcels.some(p => p.id === saved.field && (p.boundary?.length ?? 0) >= 3))) return;
      pick({ kind: 'own', farm: saved.id, parcel: saved.field || undefined }, saved.open);
      if (saved.open) openOwn(saved.id, saved.field);
    }
  }, [booted, engine, own.loaded, ownFarms, bookmark, data, openOwn, openView, pick, tracing, route, onPlace]);

  const changeOffline = useCallback(
    (next: boolean) => {
      setOffline(next);
      engine?.setOffline(next);
      if (!next) push({ tone: 'success', title: t('farmMap.toast.onlineTitle'), message: t('farmMap.toast.onlineBody') });
    },
    [engine, push],
  );

  const locate = () => {
    if (!engine) return;
    const anchor = data.anchorById[OFFICE_ANCHOR];
    if (!meRef.current) {
      const element = document.createElement('div');
      element.className = 'aq-fm-me';
      meRef.current = new Marker({ element }).setLngLat([anchor.lon - 0.002, anchor.lat + 0.002]).addTo(engine.map());
    }
    engine.fly({ center: [anchor.lon, anchor.lat], zoom: 12, duration: 2600 });
    push({ tone: 'info', title: t('farmMap.toast.locationTitle'), message: t('farmMap.toast.locationBody') });
  };

  const togglePanels = useCallback((toggle: PanelToggle) => setPanels((state) => applyPanelToggle(state, toggle)), []);
  usePanelShortcuts(togglePanels, !farmView || mini);

  useFarmMapKeys({
    engine,
    searchRef,
    guideActive: !!guide,
    tracing,
    onCancelTrace: () => stopTrace(),
    onTraceCorner: () => trace.addCentre(),
    routeOpen: !!route,
    keysOpen,
    onStopGuide: planner.stopGuide,
    onCloseRoute: planner.close,
    onCloseKeys: () => setKeysOpen(false),
    onClearSelection: () => pick(null),
    onToggleView: () => setView((v) => (v === 'sat' ? 'map' : 'sat')),
    onToggleTerrain: () => setTerrain((v) => !v),
    onOpenRoute: planner.open,
    onOpenField: () => {
      const picked = selectionRef.current;
      const target = picked?.kind === 'farm' ? data.farmById[picked.id] : null;
      if (target?.crop === 'rice') onOpenOps(target.id);
    },
    onToggleOffline: () => changeOffline(!offline),
    onOpenKeys: () => setKeysOpen(true),
    onCheckLand: checkLand,
  });

  const counts = useViewCounts(engine, stats);

  const farm = selection?.kind === 'farm' ? data.farmById[selection.id] : null;
  const surroundings = useSurroundings(engine, farm?.lat ?? Number.NaN, farm?.lon ?? Number.NaN);
  const poi = selection?.kind === 'poi' ? data.poiById[selection.id] : null;
  const ownFarm = selection?.kind === 'own' ? ownFarms.find((f) => f.id === selection.id) ?? null : null;
  const site = selection?.kind === 'mill' ? millSites.sites.find((s) => s.id === selection.id) ?? null : null;
  const rightKey = tracing ? 'trace' : route ? 'route' : ringTown && !selection ? `ring-${ringTown}` : selection ? `${selection.kind}-${selection.id}` : spot ? `site-${spot.lat}-${spot.lon}` : 'overview';
  const setLayer = (key: LayerKey, on: boolean) => setLayers((current) => ({ ...current, [key]: on }));
  const mapWidth = rootRef.current?.clientWidth ?? 1280;
  const buyerView = buyerShown && marketOn;
  const farmerView = ui.shown === 'farmer';
  const lowMotion = useMemo(() => !motionAllowed(), []);
  const rightWidth = buyerView ? Math.max(RIGHT_WIDTH, Math.min(BUYER_WIDTH, mapWidth - 420)) : RIGHT_WIDTH;

  const isOverview = panels.right && !tracing && !(marketFarm && marketOn && !route) && !route && !(farm && selection?.kind === 'farm') && !ownFarm && selection?.kind !== 'own' && !site && !poi && !spot && !(ringTown && marketOn && !selection) && !buyerShown && !(farmerView && !selection);
  const inView = useMemo(() => (engine && isOverview ? engine.inView() : []), [engine, isOverview, stats, filters]);
  const overviewStats = isOverview ? stats : null;
  const traceZoom = tracing ? stats.zoom : 0;

  const mapCenter = engine?.map().getCenter();
  const centerLat = mapCenter?.lat ?? data.anchors[0].lat;
  const centerLon = mapCenter?.lng ?? data.anchors[0].lon;
  const nearAnchor = useMemo(
    () => data.anchors.reduce((best, a) => ((a.lat - centerLat) ** 2 + (a.lon - centerLon) ** 2 < (best.lat - centerLat) ** 2 + (best.lon - centerLon) ** 2 ? a : best), data.anchors[0]),
    [data.anchors, centerLat, centerLon],
  );
  const buyerPlace = useMemo<BuyerPlace>(
    () => ({ town: nearAnchor.town, lat: nearAnchor.lat, lon: nearAnchor.lon }),
    [nearAnchor],
  );
  const centreFarm = useMemo<Farm | null>(() => {
    if (!mapCenter) return data.farms[0] ?? null;
    return data.farms.reduce<Farm | null>((best, f) => (!best || (f.lat - mapCenter.lat) ** 2 + (f.lon - mapCenter.lng) ** 2 < (best.lat - mapCenter.lat) ** 2 + (best.lon - mapCenter.lng) ** 2 ? f : best), null);
  }, [data.farms, mapCenter?.lat, mapCenter?.lng]);
  const [soldFrom, setSoldFrom] = useState<Farm | null>(null);
  const homeFarm = farm ?? soldFrom ?? centreFarm;
  const sellFromTop = useCallback(() => {
    if (!homeFarm) return;
    setSoldFrom(homeFarm);
    setMarketFarm(homeFarm);
  }, [homeFarm]);
  useEffect(() => {
    if (farm) setSoldFrom(farm);
  }, [farm]);
  const closeMarket = useCallback(() => setMarketFarm(null), []);
  const closeRingTown = useCallback(() => setRingTown(null), []);

  const ownNotice = ownFarmsNotice({ loaded: own.loaded, error: own.error, incomplete: own.incomplete, count: yours.length });
  const rightContent = useMemo(() => {
    if (!panels.right) return null;
    if (tracing) return (
      <TraceDetail
        corners={trace.corners}
        zoom={traceZoom}
        onZoomIn={() => {
          const centre = engine?.map().getCenter();
          if (centre) engine?.fly({ center: [centre.lng, centre.lat], zoom: TRACE_MIN_ZOOM + 2, duration: 1800 });
        }}
        onAddCentre={trace.addCentre}
        crosshair={trace.crosshair}
        onReplace={trace.replace}
        onUndo={trace.undo}
        onClear={trace.clear}
        onCancel={stopTrace}
        existing={yours.map((f) => f.id)}
        onSaved={(farmId) => {
          const corners = trace.corners;
          const lat = corners.reduce((s, c) => s + c[0], 0) / corners.length;
          const lon = corners.reduce((s, c) => s + c[1], 0) / corners.length;
          stopTrace();
          own.reload();
          pick({ kind: 'own', farm: farmId }, true);
          engine?.fly({ center: [lon, lat], zoom: 16, duration: 1800 });
        }}
      />
    );
    if (marketFarm && marketOn && !route) return (
      <MarketPanel farm={{ ...marketFarm, produce: produceForCrop(marketFarm.crop) }} onClose={closeMarket} onDirections={planner.openTo} />
    );
    if (route) return (
      <RoutePanel route={route} onChange={planner.patch} onClose={planner.close} onStart={planner.start} />
    );
    if (farm && selection?.kind === 'farm') return (
      <FarmDetail farm={farm} field={selection.field} onRoute={planner.open} market={market} onMarket={() => setMarketFarm(farm)} onFocus={() => engine?.focusFarm(farm)} onPick={pick} onOpenOps={onOpenOps} onOpen3d={() => openView(fromExample(farm, selection.field))} surroundings={surroundings} />
    );
    if (ownFarm) return (
      <OwnFarmDetail
        farm={ownFarm}
        onLink={(fieldId) => own.link(ownFarm.id, fieldId)}
        onOpen3d={() => openOwn(ownFarm.id, selection?.kind === 'own' && selection.parcel ? selection.parcel : season?.farmId === ownFarm.id ? season.parcelId : null)}
        onFocus={() => {
          const centre = farmCentroid(ownFarm.spec);
          if (centre) engine?.fly({ center: [centre.lon, centre.lat], zoom: 15, duration: 2200 });
        }}
        onPlaySeason={(run, parcelId, replica) => {
          setSeason({ farmId: ownFarm.id, parcelId, run, year: 0, engine: 'own', tint: 'ponded_mm' });
          if (isPhone()) setPanels((p) => ({ ...p, right: false }));
          const ring = ownFarm.spec.parcels.find((p) => p.id === parcelId)?.boundary;
          if (ring?.length) engine?.fly({ center: [ring.reduce((s, c) => s + c[1], 0) / ring.length, ring.reduce((s, c) => s + c[0], 0) / ring.length], zoom: 17, duration: 2000 });
          setPlayback({ day: 0, playing: !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, speed: 4, carry: 0 });
          if (replica) openOwn(ownFarm.id, parcelId);
        }}
        extra={<DeliversTo farmId={ownFarm.id} parcels={ownFarm.spec.parcels.map((p) => p.id)} sites={millSites.sites} onChanged={millSites.reload} />}
      />
    );
    if (selection?.kind === 'own') return (
      <DetailSection>
        <p className="aq-fm-note">{t('farmMap.view.loadingFarm')}</p>
      </DetailSection>
    );
    if (site) return (
      <SiteDetail site={site} onFocus={() => engine?.fly({ center: [site.centroid[1], site.centroid[0]], zoom: 16.5, duration: 2200 })} />
    );
    if (poi) return (
      <PoiDetail poi={poi} onRoute={planner.open} onPick={pick} />
    );
    if (spot) return (
      <>
        <DetailSection className="is-head">
          <h2 className="aq-title">{t('farmMap.view.landCheck')}</h2>
          <p className="aq-meta">{spot.lat.toFixed(SPOT_DECIMALS)}, {spot.lon.toFixed(SPOT_DECIMALS)} · {t('farmMap.view.spotNote')}</p>
        </DetailSection>
        <DetailSection>
          <TechniqueFit lat={spot.lat} lon={spot.lon} />
        </DetailSection>
      </>
    );
    if (ringTown && marketOn && !selection) return <RingDetail town={ringTown} produce={balanceProduce} onProduce={setBalanceProduce} onClose={closeRingTown} />;
    if (rivers.on && !selection) return <RiverDetail rivers={rivers} towns={towns} division={division} onChange={openDivision} />;
    if (division && !selection) return <DivisionDetail id={division} towns={towns} onChange={openDivision} />;
    if (buyerView) return <BuyerMapShell place={buyerPlace} onDirections={planner.openTo} />;
    if (buyerShown) return (
      <DetailSection className="is-head">
        <h2 className="aq-title">{t('farmMap.buyer.title')}</h2>
        <MarketAccessNote access={market} />
      </DetailSection>
    );
    if (farmerView && !selection) return <TodayCard farm={homeFarm} market={market} onSell={sellFromTop} />;
    return (
      <>
        <DetailSection>
          <AqSectionLabel aside={own.error ? t('farmMap.common.unavailableLower') : undefined}>{t('farmMap.view.yourFarms')}</AqSectionLabel>
          {ownNotice === 'loading' ? <p className="aq-fm-note" role="status">{my ? 'သင့်လယ်ယာများ ဖွင့်နေသည်…' : 'Loading your farms…'}</p> : null}
          {ownNotice === 'error' ? <p className="aq-fm-note" role="alert">{t('farmMap.view.ownFailed', { error: own.error ?? '' })}</p> : null}
          {ownNotice === 'incomplete' ? <p className="aq-fm-note" role="alert">{my ? 'လယ်ယာအချို့ကို မဖွင့်နိုင်ပါ။ စာရင်း မပြည့်စုံပါ။' : 'Some farms could not be loaded. This list is incomplete.'}</p> : null}
          {ownNotice === 'error' || ownNotice === 'incomplete' ? <AqButton large onClick={own.reload}>{t('farmMap.common.retry')}</AqButton> : null}
          {ownNotice === 'empty' ? <p className="aq-fm-note">{t('farmMap.view.noOwn')}</p> : null}
          {own.error ? null : <FarmsRollup farms={ownFarms} />}
          <AqButton onClick={startTrace}><PenLine size={14} aria-hidden="true" />{t('farmMap.trace.title')}</AqButton>
          <PhotoLocate onFound={(lat, lon) => (inAsean({ lat, lon }) ? pick({ kind: 'coord', lat, lon }) : push({ tone: 'info', title: t('farmMap.search.label'), message: t('farmMap.search.outsideAsean') }))} />
          {activeSession()?.roles.includes('manager') && <SitesUpload onDone={millSites.reload} />}
          {millSites.sites.map((s) => (
            <button key={s.id} type="button" className="aq-fm-near" onClick={() => pick({ kind: 'mill', id: s.id })}>
              <i className="aq-fm-flag is-unknown" aria-hidden="true" />
              <span className="aq-fm-near-copy">
                <span className="aq-fm-near-name">{s.name}</span>
                <span className="aq-fm-near-sub">{t('farmMap.site.kind')} · {t('farmMap.site.suppliersN', { n: s.suppliers.length })}</span>
              </span>
            </button>
          ))}
          {[...yours, ...demos].map((f) => (
            <button key={f.id} type="button" className="aq-fm-near" onClick={() => { pick({ kind: 'own', farm: f.id }); openOwn(f.id,null); }}>
              <i className={`aq-fm-flag is-${f.status}`} aria-hidden="true" />
              <span className="aq-fm-near-copy">
                <span className="aq-fm-near-name">{f.spec.farm.name ?? f.id}</span>
                <span className="aq-fm-near-sub">
                  {f.id}{!farmCentroid(f.spec) && <> · {t('farmMap.own.noLocation')}</>}
                </span>
                <span className="aq-fm-near-sub">{statusLabel(f.status)} · {t('farmMap.common.parcels', { n: f.spec.parcels.length })} · {f.seed ? t('farmMap.view.demoContract') : t('farmMap.view.fromFile')}</span>
              </span>
            </button>
          ))}
        </DetailSection>
        <OverviewPanel farms={inView} stats={overviewStats ?? stats} onPick={pick} />
      </>
    );
  }, [
    division,
    openDivision,
    towns,
    rivers,
    panels.right,
    tracing,
    trace.corners,
    traceZoom,
    engine,
    trace.addCentre,
    trace.crosshair,
    trace.replace,
    trace.undo,
    trace.clear,
    stopTrace,
    yours,
    demos,
    ownFarms,
    own.reload,
    own.link,
    own.error,
    ownNotice,
    my,
    market,
    buyerShown,
    pick,
    marketFarm,
    route,
    closeMarket,
    planner.openTo,
    planner.patch,
    planner.close,
    planner.start,
    planner.open,
    farm,
    selection,
    marketOn,
    onOpenOps,
    openView,
    surroundings,
    ownFarm,
    openOwn,
    season,
    millSites.sites,
    millSites.reload,
    t,
    site,
    poi,
    spot,
    ringTown,
    balanceProduce,
    closeRingTown,
    buyerView,
    buyerPlace,
    farmerView,
    homeFarm,
    sellFromTop,
    startTrace,
    push,
    inView,
    overviewStats,
  ]);

  const shown = useMemo(() => {
    if (farmView) return farmView;
    if (farm) return fromExample(farm, selection?.kind === 'farm' ? selection.field ?? null : null);
    const target = ownFarm && fromOwn(ownFarm.id, ownFarm.spec, selection?.kind === 'own' ? selection.parcel ?? null : null);
    return target && { ...target, contract: ownFarm.sha256 };
  }, [farmView, farm, ownFarm, selection]);
  const mark = useMemo<FarmBookmark | null>(() => markFarm(shown, !!farmView)
    ?? (ownFarm ? { kind: 'own', id: ownFarm.id, contract: ownFarm.sha256, field: '', open: false } : null), [shown, farmView, ownFarm]);
  const shownLabel = shown?.label ?? ownFarm?.spec.farm.name ?? null;
  const ownChecking = !farmView && !ownFarm && selection?.kind === 'own' && own.offline(selection.id);
  useEffect(() => {
    if (restore.current || ownChecking) return;
    if (bookmark) bookmark.current = mark;
    onPlace?.(mark && { kind: mark.kind, farmId: mark.id, label: shownLabel, parcelId: mark.field || null, contract: mark.contract ?? null });
  }, [bookmark, onPlace, mark, shownLabel, ownChecking]);

  const latest = farmView?.kind === 'own' ? ownFarms.find(f => f.id === farmView.id) : undefined;
  const activeFarm = latest?.sha256 === farmView?.contract ? latest : undefined;
  useEffect(() => {
    if (farmView?.kind !== 'own' || !own.loaded || own.offline(farmView.id)) return;
    if (!latest) {
      setSeason(null);
      closeView();
      return;
    }
    if (latest.sha256 === farmView.contract) return;
    const next = fromOwn(latest.id, latest.spec, farmView.selectedId);
    setSeason(null);
    if (!next || !inAsean(next.centre) || (next.selectedId && !next.fields.some(f => f.id === next.selectedId))) {
      closeView();
      return;
    }
    setFarmView({ ...next, contract: latest.sha256 });
  }, [latest, farmView, own.loaded, own.error, closeView]);
  const example = farmView?.kind==='example' ? data.farmById[farmView.id] : undefined;
  const timeline = season && (!farmView || (activeFarm && season.farmId===activeFarm.id && season.parcelId===mainField(farmView)?.id)) ? (
    <SeasonTimeline run={season.run} parcelId={season.parcelId} year={season.year} engine={season.engine}
      tint={season.tint} playback={playback}
      onYear={year=>{
        setSeason(s=>s?{...s,year}:s);
        setPlayback(p=>({...p,playing:false,day:0,carry:0}));
      }}
      onEngine={engine=>{
        setSeason(s=>s?{...s,engine}:s);
        setPlayback(p=>({...p,playing:false,day:0,carry:0}));
      }}
      onTint={tint=>setSeason(s=>s?{...s,tint}:s)}
      onPlayback={setPlayback}
      onReplica={farmView?undefined:()=>openOwn(season.farmId,season.parcelId)}
      onClose={()=>setSeason(null)} />
  ) : null;

  return (
    <div ref={rootRef} className={`aq-root aq-farmmap${tracing ? ' is-tracing' : ''}${buyerView ? ' is-buyer' : ''}${farmerView ? ' is-farmer' : ''}${farmerView && lowMotion ? ' is-low-motion' : ''}${panels.right ? ' has-details' : ''}`} style={buyerView ? ({ '--aq-fm-right-w': `${rightWidth}px` } as React.CSSProperties) : undefined}>
      <div style={{display:'contents'}} inert={!!farmView && !mini}>
      <div className="aq-fm-stage">
        <div ref={mapRef} className="aq-fm-map" />
        <canvas ref={fogRef} className="aq-fm-fog" aria-hidden="true" />
        <div className="aq-fm-tipbox"><HoverTip info={farmView || (layerTab === 'harvest' && panels.left && stats.zoom < 10) ? null : hover} width={mapWidth} /></div>
        {tracing ? <div ref={trace.crosshairRef} className="aq-fm-crosshair" aria-hidden="true" /> : null}
      </div>
      {farmerView ? <FarmerTopBar farmName={homeFarm?.name ?? null} market={market} onSell={sellFromTop} /> : null}
      {farmerView ? null : <FarmMapTopBar
        view={view}
        farms={data.farms.length}
        canRoute={!!selection && selection.kind !== 'own' && selection.kind !== 'mill' && !route}
        searchRef={searchRef}
        onView={setView}
        onPick={pickSearch}
        onRoute={planner.open}
        onKeys={() => setKeysOpen(true)}
        onOpenFleet={onOpenFleet}
        viewAs={ui.viewAs}
        onViewAs={ui.mode === 'dev' ? ui.setViewAs : undefined}
      />}
      {ui.mode === 'dev' && ui.viewAs ? (
        <p className="aq-fm-viewas-banner" role="status">{t('farmMap.mode.banner', { mode: t(ui.viewAs === 'farmer' ? 'farmMap.mode.farmer' : 'farmMap.mode.buyer') })}</p>
      ) : null}
      <div className="aq-fm-left">
        {panels.left ? (
          <FarmMapLayerPanel
            tab={layerTab}
            setTab={setLayerTab}
            harvest={<React.Suspense fallback="…">
              <HarvestWatch farms={ownFarms} engine={booted && !tracing && !route && !farmView ? engine : null} loaded={own.loaded} error={!!own.error}
                incomplete={own.incomplete} reload={own.reload} />
            </React.Suspense>}
            layers={layers}
            filters={filters}
            zoom={stats.zoom}
            counts={counts}
            onLayer={setLayer}
            onFilters={setFilters}
            onHide={() => togglePanels('left')}
          />
        ) : (
          <AqReopen side="left" label={t('farmMap.view.showLayers')} onClick={() => togglePanels('left')} />
        )}
        {booted && engine && panels.left && layerTab !== 'harvest' ? <Minimap engine={engine} loaded={stats.chunks.loaded} evicted={stats.chunks.evicted} /> : null}
      </div>
      <div className="aq-fm-right">
        {notice}
        {panels.right ? (
          <AqPanel label={t('farmMap.view.details')} side="right" hideLabel={t('farmMap.view.hideDetails')} onHide={() => togglePanels('right')}>
            {(selection || spot) && !route && !tracing ? (
              <button type="button" className="aq-fm-close aq-icon-btn" aria-label={t('farmMap.view.closeDetails')} onClick={() => pick(null)}>
                <X size={15} aria-hidden="true" />
              </button>
            ) : null}
            <div key={rightKey} className="aq-panel-scroll aq-fm-right-body aq-fm-slide">
              {rightContent}
            </div>
          </AqPanel>
        ) : (
          <AqReopen side="right" label={t('farmMap.view.showDetails')} onClick={() => togglePanels('right')} />
        )}
      </div>
      {engine && booted && !farmView && view === 'map' ? <FarmlandLegend engine={engine} towns={towns} rivers={rivers} onFloods={showFloods} zoom={stats.zoom} rightOffset={panels.right ? rightWidth + 22 : 56} value={division ?? ''} onChange={openDivision} /> : null}
      {engine ? (
        <MapControls
          engine={engine}
          bearing={stats.bearing}
          pitch={stats.pitch}
          terrain={terrain}
          cinematic={cinematic}
          rightOffset={panels.right ? rightWidth + 22 : 56}
          onTerrain={setTerrain}
          onCinematic={setCinematic}
          onLocate={locate}
          onCheckLand={checkLand}
        />
      ) : null}
      {farm && !route && (!farmView || mini) ? (
        <FarmSelectionBar farm={farm} leftOpen={panels.left} rightOpen={panels.right}
          onOpen3d={() => openView(fromExample(farm, selection?.kind === 'farm' ? selection.field ?? null : null))}
          onOpenField={onOpenOps} onRoute={planner.open} onSell={marketOn ? () => setMarketFarm(farm) : undefined} onClear={() => pick(null)} />
      ) : null}
      {!farmView && timeline}
      {guide && route?.result ? <GuideHud guide={guide} steps={route.result.steps} mode={route.mode} onStop={planner.stopGuide} /> : null}
      {offline && !guide ? <OfflineBanner cached={stats.chunks.loaded} onReconnect={() => changeOffline(false)} /> : null}
      <FarmMapToasts items={toasts.items} dismiss={toasts.dismiss} />
      <StatusStrip stats={stats} offline={offline} onOffline={changeOffline} onRetry={() => engine?.retryAll()} />
      {keysOpen ? <KeysDialog onClose={() => setKeysOpen(false)} /> : null}
      {!booted ? <BootScreen step={boot} failed={bootFail} /> : null}
      </div>
      {farmView?.kind === 'own' && own.offline(farmView.id) ?
        <div className="aq-fm-boot" role="status">
          <div className="aq-fm-boot-card">
            <p>{t('farmMap.common.unavailable')}</p>
            <button className="aq-btn aq-btn-primary" onClick={own.reload}>{t('farmMap.common.retry')}</button>
            <button className="aq-btn aq-btn-secondary" onClick={closeView}>{t('farmMap.common.close')}</button>
          </div>
        </div> : farmView && (farmView.kind !== 'own' || activeFarm) && <FarmView
        key={JSON.stringify([farmView.kind,farmView.id,farmView.contract])}
        target={farmView} plannerEnabled={marketOn} own={activeFarm} example={example}
        season={season && timeline ? {run:season.run,year:season.year,day:playback.day,parcelId:season.parcelId,engine:season.engine} : null}
        timeline={timeline} mini={mini}
        onMini={next=>{
          if(next) setPlayback(p=>({...p,playing:false}));
          else if (engine) {
            const map=engine.map(), centre=map.getCenter();
            savedCamera.current={center:[centre.lng,centre.lat],zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()};
            pick(farmView.kind==='own'?{kind:'own',farm:farmView.id,parcel:farmView.selectedId??undefined}:{kind:'farm',id:farmView.id,field:farmView.selectedId??undefined},true);
          }
          setMini(next);
        }}
        onSelect={id=>{
          if (id === mainField(farmView)?.id || !farmView.fields.some(field => field.id === id)) return;
          if (farmView.kind==='example') pick({kind:'farm',id:farmView.id,field:id},true);
          else pick({kind:'own',farm:farmView.id,parcel:id},true);
          openView({...farmView,selectedId:id});
        }}
        onPlay={(run,parcelId)=>{
          if(activeFarm && parcelId===mainField(farmView)?.id) {
            setSeason({farmId:activeFarm.id,parcelId,run,year:0,engine:'own',tint:'ponded_mm'});
            setPlayback({day:0,playing:!lowMotion,speed:4,carry:0});
          }
        }}
        onMarket={example && marketOn ? ()=>{closeView();setPanels({left:false,right:true});setMarketFarm(example);} : undefined}
        onRoute={example ? ()=>{closeView();planner.open();} : undefined}
        onOps={example?.crop==='rice' ? ()=>{closeView();onOpenOps(example.id);} : undefined}
        onDetails={()=>{closeView();setPanels({left:false,right:true});}}
        capture={capture} onClose={closeView}
      />}
    </div>
  );
};
