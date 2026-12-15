import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type RootState } from '@react-three/fiber';
import { OrbitControls, Sky } from '@react-three/drei';
import {
  ArrowLeft,
  Plus,
  Maximize,
  Minimize,
  PanelLeft,
  Minus,
  Focus,
  Sun,
  CircleHelp,
  Eye,
  Info,
  Loader,
  Map as MapIcon,
  Ruler,
  X,
} from 'lucide-react';
import type { SeasonReplay } from '../../lib/api.ts';
import { SAT_ATTRIBUTION } from '../../lib/farmmap/basemapTheme.ts';
import { engineDays } from '../../lib/farmmap/seasonPlayback.ts';
import { sunAt } from '../../lib/farmmap/sun.ts';
import { fieldFacts } from '../../lib/farmview/annotations.ts';
import { fieldLayout, type FieldLayout } from '../../lib/farmview/fieldLayout.ts';
import { mainField, type FarmTarget, type TargetField } from '../../lib/farmview/farmTarget.ts';
import { sunPosition, weedDensity } from '../../lib/farmview/seasonField.ts';
import { OMT_ATTRIBUTION } from '../../lib/farmview/captureOmt.ts';
import { buildProfile, type Chip } from '../../lib/farmview/profile.ts';
import { HEIGHT_KEY, distanceWord, heightLine, terrainKey } from '../../lib/farmview/plainHud.ts';
import {
  DEM_ERROR_M,
  fieldHeights,
  floodBasis,
  floodClass,
  lowLyingNotes,
  waterLevelM,
  waterSceneY,
  type FloodBasis,
} from '../../lib/farmview/flood.ts';
import { cropLabel } from '../../lib/farmmap/farmMapText.ts';
import { FarmMark } from '../FarmMark.tsx';
import { usePanelShortcuts } from '../../lib/usePanelShortcuts.ts';
import { flightPath, makeLab, pauseLab, type Lab } from '../../lib/farmview/fieldLab.ts';
import { parcelReport } from '../../lib/farmview/fieldEvidence.ts';
import { Equipment, FlightControls } from './Equipment.tsx';
import { Forecast, Sensors, Benchmark, Impact, RemoteLayers } from './FieldEvidence.tsx';
import { SeasonSection } from '../farmmap/SeasonSection.tsx';
import { ModelResults } from './ModelResults.tsx';
import { WeatherBlock } from '../farmmap/WeatherBlock.tsx';
import { MarketStrip } from '../farmmap/MarketGlance.tsx';
import type { Farm } from '../../lib/farmmap/farmMapTypes.ts';
import type { OwnFarmLive } from '../farmmap/useOwnFarms.ts';
import './fieldWorkspace.css';
import {
  FAR_HALF_KM,
  NEIGHBOURHOOD_HALF_KM,
  RELIEF_ATTRIBUTION,
  clampCamera,
  clearView,
  fogDensity,
  heightAt,
  ringPlan,
  slopeStats,
} from '../../lib/farmview/terrain.ts';
import { nearest, type NearFeature } from '../../lib/farmmap/surroundings.ts';
import { bboxOf } from '../../lib/farmview/farmTarget.ts';
import { inside, localFrame, type XZ } from '../../lib/fieldsim/localFrame.ts';
import { stageForDvs } from '../../lib/fieldsim/models.ts';
import { REPLICA_COLOR } from '../../lib/fieldsim/replicaTheme.ts';
import { attachContextLossRecovery } from '../../lib/webglContextRecovery.ts';
import { useT, type Key } from '../../lib/i18n.ts';
import { CanvasErrorBoundary } from '../farm3d/CanvasErrorBoundary.tsx';
import { FieldAnnotations } from './FieldAnnotations.tsx';
import { PlannerPanel } from './PlannerPanel.tsx';
import { TrenchRing } from './TrenchRing.tsx';
import type { WaterPlan } from '../../lib/farmview/planner.ts';
import { FieldLayer } from './FieldLayer.tsx';
import { BUND_WIDTH_M, useFieldTextures } from './fieldKit.ts';
import { ReplicaModels } from './ReplicaModels.tsx';
import { useGround, type Patch } from './useGround.ts';
import { FarmViewGuide } from './FarmViewGuide.tsx';
import { FloodPanel } from './FloodPanel.tsx';
import { Neighbourhood } from './Neighbourhood.tsx';
import { IllustratedFarm } from './IllustratedFarm.tsx';
import { centroid } from '../../lib/farmview/annotations.ts';
import { FieldSurface } from './FieldSurface.tsx';
import { useNeighbourhood, type Capture } from './useNeighbourhood.ts';
import { useRisk, useVolcano, useWeatherNow } from './useFarmFacts.ts';
import { Weather } from './Weather.tsx';
import { WeatherPanel, type WeatherChoice } from './WeatherPanel.tsx';
import { budgetFor } from '../../lib/farmview/budget.ts';
import { reducedMotion } from '../../lib/inputs/motion.ts';
import { effectsFor, fogScale, lightScale, previewWeather, toWeatherNow } from '../../lib/farmview/weatherFx.ts';

const levelGround = () => 0;
const LOD1_ABOVE = 2500;
const EYE_HEIGHT_M = 1.6;
const FALLBACK_SQUARE_DEG = 0.0002;
const MAX_VIEW_DISTANCE_M = 1200;
const MIN_LIGHT_ELEVATION_DEG = 28;
const MIN_FRAMING_SPAN_M = 60;
const OVERVIEW_HEIGHT = 1.12;
const OVERVIEW_BACK = 1.1;
const OVERVIEW_CLEARANCE = 0.3;
const SIGHT_MARGIN_M = 8;
const NIGHT_SUN_DEG = -18;
const STATS_EVERY_FRAMES = 10;
const PREVIEW_SUN_DEG = 55;

export interface FarmViewSeason {
  run: SeasonReplay;
  year: number;
  day: number;
  parcelId: string;
  engine: string;
}

interface FarmViewProps {
  target: FarmTarget;
  season?: FarmViewSeason | null;
  capture?: Capture;
  own?: OwnFarmLive;
  example?: Farm;
  plannerEnabled?: boolean;
  mini: boolean;
  timeline: React.ReactNode;
  onMini: (mini: boolean) => void;
  onSelect: (id: string) => void;
  onPlay: (run: SeasonReplay, parcelId: string) => void;
  onMarket?: () => void;
  onRoute?: () => void;
  onOps?: () => void;
  onDetails: () => void;
  onClose: () => void;
}

const CHIP_LABEL: Record<string, Key> = {
  elevation: 'farmMap.farm.elevation',
  slope: 'farmMap.farmView.slope',
  river: 'farmMap.near.river',
  canal: 'farmMap.near.canal',
  coast: 'farmMap.near.coast',
  lake: 'farmMap.near.lake',
  forest: 'farmMap.near.forest',
  wetland: 'farmMap.near.wetland',
  peak: 'farmMap.near.peak',
  volcano: 'farmMap.farmView.volcano',
};

const chipText = (chip: Chip, label: string) =>
  `${label}: ${chip.value === null ? '—' : `${chip.unit === 'km' ? chip.value.toFixed(1) : Math.round(chip.value)} ${chip.unit === 'deg' ? '°' : chip.unit}`}${chip.name ? ` · ${chip.name}` : ''}`;

function CameraOffset({ panel, mini, zoom }: { panel: boolean; mini: boolean; zoom: React.MutableRefObject<number> }) {
  const { camera, size, controls } = useThree();
  React.useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || !size.width || !size.height) return;
    const shift = panel && !mini && size.width > 720 ? Math.min(170, size.width * 0.16) : 0;
    const room = size.width - (shift ? 350 : mini ? 0 : 56);
    camera.zoom = Math.min(1, Math.max(0.54, room / size.height));
    camera.setViewOffset(size.width, size.height, -shift, 0, size.width, size.height);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, panel, mini]);
  useFrame(() => {
    if (!zoom.current || !controls) return;
    const orbit = controls as unknown as ViewControls;
    camera.position.sub(orbit.target).multiplyScalar(zoom.current).add(orbit.target);
    orbit.update();
    zoom.current = 0;
  });
  return null;
}

interface ViewControls {
  target: THREE.Vector3;
  update: () => void;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function openRing(ring: readonly XZ[]): XZ[] {
  const last = ring.at(-1);
  return last && ring.length > 1 && last[0] === ring[0][0] && last[1] === ring[0][1] ? ring.slice(0, -1) : [...ring];
}

interface Framing {
  centre: XZ;
  span: number;
}

const ViewPreset: React.FC<{
  eye: boolean;
  ring: readonly XZ[];
  framing: Framing;
  baseY: number;
  ready: boolean;
  groundAt: (x: number, z: number) => number;
}> = ({ eye, ring, framing, baseY, ready, groundAt }) => {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as ViewControls | null;
  React.useLayoutEffect(() => {
    if (!controls) return;
    if (eye && ring.length) {
      const corner = ring.reduce((best, p) => (p[0] + p[1] > best[0] + best[1] ? p : best));
      camera.position.set(corner[0], groundAt(...corner) + EYE_HEIGHT_M, corner[1]);
      const [x, z] = centroid(ring);
      controls.target.set(x, baseY + EYE_HEIGHT_M * 0.4, z);
    } else {
      const [cx, cz] = framing.centre;
      const px = cx + framing.span * 0.45;
      const pz = cz + framing.span * OVERVIEW_BACK;
      const y = Math.max(
        baseY + framing.span * OVERVIEW_HEIGHT,
        ready ? groundAt(px, pz) + framing.span * OVERVIEW_CLEARANCE : 0,
      );
      const eyePos = ready
        ? clearView({ x: px, y, z: pz }, { x: cx, y: baseY, z: cz }, groundAt, SIGHT_MARGIN_M)
        : { x: px, y, z: pz };
      camera.position.set(eyePos.x, eyePos.y, eyePos.z);
      controls.target.set(cx, baseY, cz);
    }
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eye, ring, framing, baseY, ready, camera, controls]);
  return null;
};

const CameraLimits: React.FC<{ eye: boolean; groundAt: (x: number, z: number) => number }> = ({ eye, groundAt }) => {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as ViewControls | null;
  useFrame(() => {
    if (!controls) return;
    const next = clampCamera(
      { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      { x: controls.target.x, y: controls.target.y, z: controls.target.z },
      {
        halfM: NEIGHBOURHOOD_HALF_KM * 1000,
        minAbove: eye ? EYE_HEIGHT_M * 0.75 : 2,
        maxDistance: MAX_VIEW_DISTANCE_M,
        groundAt,
      },
    );
    const moved =
      Math.abs(next.pos.x - camera.position.x) +
      Math.abs(next.pos.y - camera.position.y) +
      Math.abs(next.pos.z - camera.position.z) +
      Math.abs(next.target.x - controls.target.x) +
      Math.abs(next.target.z - controls.target.z);
    if (moved < 1e-4) return;
    camera.position.set(next.pos.x, next.pos.y, next.pos.z);
    controls.target.set(next.target.x, controls.target.y, next.target.z);
    controls.update();
  });
  return null;
};

const DrawStats: React.FC = () => {
  const gl = useThree((state) => state.gl);
  const frames = useRef(0);
  useFrame(() => {
    frames.current += 1;
    if (frames.current % STATS_EVERY_FRAMES) return;
    const root = gl.domElement.closest<HTMLElement>('.aq-fm-replica');
    if (!root) return;
    root.dataset.drawCalls = String(gl.info.render.calls);
    root.dataset.triangles = String(gl.info.render.triangles);
  });
  return null;
};

const WaterPlane: React.FC<{ y: number }> = ({ y }) => (
  <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
    <planeGeometry args={[NEIGHBOURHOOD_HALF_KM * 2000, NEIGHBOURHOOD_HALF_KM * 2000]} />
    <meshStandardMaterial color={REPLICA_COLOR.water} transparent opacity={0.6} depthWrite={false} roughness={0.2} />
  </mesh>
);

function FieldPin({ ring, groundAt, pin }: {
  ring: XZ[];
  groundAt: (x: number, z: number) => number;
  pin: React.RefObject<HTMLSpanElement | null>;
}) {
  const [x, z] = useMemo(() => centroid(ring), [ring]);
  const point = useMemo(() => new THREE.Vector3(), []);
  const y = groundAt(x, z) + 1;
  useFrame(({ camera, size }) => {
    if (!pin.current) return;
    point.set(x, y, z).project(camera);
    pin.current.hidden = Math.abs(point.z) > 1;
    pin.current.style.transform = `translate(${((1 + point.x) * size.width) / 2}px,${((1 - point.y) * size.height) / 2}px) translate(-50%,-50%)`;
  });
  return null;
}

const GroundPatches: React.FC<{ patches: readonly Patch[]; pick: (point: XZ) => void }> = ({ patches, pick }) => (
  <group onClick={event => {
    if (event.delta >= 4) return;
    event.stopPropagation();
    pick([event.point.x, event.point.z]);
  }}>
    {!patches.length && (
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[FAR_HALF_KM * 2000, FAR_HALF_KM * 2000]} />
        <meshBasicMaterial color={REPLICA_COLOR.groundFallback} />
      </mesh>
    )}
    {patches.map((patch) => (
      <mesh key={patch.key} geometry={patch.geometry} renderOrder={patch.order} receiveShadow={patch.key === 'farm'}>
        <meshStandardMaterial
          map={patch.texture ?? undefined}
          color={patch.texture ? '#ffffff' : REPLICA_COLOR.groundFallback}
          roughness={1}
          toneMapped={false}
          polygonOffset
          polygonOffsetFactor={-patch.order}
          polygonOffsetUnits={-patch.order}
        />
      </mesh>
    ))}
  </group>
);

interface PlacedField {
  field: TargetField;
  ring: XZ[];
  main: boolean;
}

export const FarmView: React.FC<FarmViewProps> = ({
  target,
  season,
  capture,
  onClose,
  own,
  example,
  plannerEnabled,
  mini,
  timeline,
  onMini,
  onSelect,
  onPlay,
  onMarket,
  onRoute,
  onOps,
  onDetails,
}) => {
  const t = useT();
  const closeRef = useRef<HTMLButtonElement>(null);
  const pin = useRef<HTMLSpanElement>(null);
  const detach = useRef<() => void>(() => {});
  const [lost, setLost] = useState(false);
  const [eye, setEye] = useState(false);
  const [measures, setMeasures] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(Boolean(document.fullscreenElement));
  const [expanded, setExpanded] = useState(false);
  const zoom = useRef(0);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const [panel, setPanel] = useState(true);
  const [tab, setTab] = useState<'field' | 'forecast' | 'market'>('field');
  const [pilot, setPilot] = useState(0);
  const [fleet, setFleet] = useState<Lab[]>([]);
  const [reset, setReset] = useState(0);
  const [mapped, setMapped] = useState(true);
  const [boundaries, setBoundaries] = useState(true);
  const [layer, setLayer] = useState('crop');
  usePanelShortcuts(() => setPanel((p) => !p), !mini);
  useEffect(() => {
    const sync = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggleFull = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (expanded) setExpanded(false);
    else {
      const host = root.current?.parentElement;
      if (host?.requestFullscreen) {
        try {
          await host.requestFullscreen();
          return;
        } catch {
          setExpanded(true);
        }
      } else setExpanded(true);
    }
  };
  const leave = (action: () => void) => {
    if (document.fullscreenElement === root.current?.parentElement) void document.exitFullscreen();
    setExpanded(false);
    action();
  };
  const [waterPlan, setWaterPlan] = useState<WaterPlan | null>(null);
  const [depth, setDepth] = useState(0);
  const [manualWeather, setWxChoice] = useState<WeatherChoice>('now');
  const [daylight, setDaylight] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);
  const closeGuide = () => setGuideOpen(false);
  const textures = useFieldTextures();
  const main = useMemo(() => mainField(target), [target]);
  const fieldFrame = useMemo(() => {
    const ring = main
      ? main.ring
      : ([
          [target.centre.lat - FALLBACK_SQUARE_DEG, target.centre.lon - FALLBACK_SQUARE_DEG],
          [target.centre.lat - FALLBACK_SQUARE_DEG, target.centre.lon + FALLBACK_SQUARE_DEG],
          [target.centre.lat + FALLBACK_SQUARE_DEG, target.centre.lon + FALLBACK_SQUARE_DEG],
          [target.centre.lat + FALLBACK_SQUARE_DEG, target.centre.lon - FALLBACK_SQUARE_DEG],
        ] as [number, number][]);
    return localFrame(ring);
  }, [main, target.centre.lat, target.centre.lon]);
  const sharedFrame = useMemo(() => {
    if (target.fields.length < 2) return null;
    const points = target.fields.flatMap(field => field.ring);
    const local = localFrame(points);
    if (!local || local.ring.some(([x, z]) => Math.hypot(x, z) > (NEIGHBOURHOOD_HALF_KM * 1000) / 2)) return null;
    return local;
  }, [target.fields]);
  const frame = sharedFrame ?? fieldFrame;
  const fieldRings = useMemo(() => frame
    ? target.fields.map(field => openRing(field.ring.map(([la, lo]) => frame.toLocal(la, lo))))
    : [], [frame, target.fields]);
  const placed = useMemo<PlacedField[]>(() => fieldRings.map((ring, index) => ({
    field: target.fields[index], ring, main: target.fields[index].id === main?.id,
  })), [fieldRings, target.fields, main]);
  const totalHa = useMemo(() => fieldRings.reduce((sum, ring) => sum + fieldFacts(ring).areaHa, 0), [fieldRings]);
  const isolated = !sharedFrame && target.fields.length > 1 ? main : null;
  const rings = useMemo(() => {
    if (!frame) return null;
    const box = isolated ? bboxOf(isolated.ring, frame.origin) : target.bbox;
    return ringPlan(box, frame.origin);
  }, [frame, target.bbox, isolated]);
  const ground = useGround(frame, rings, fieldRings, Boolean(season));
  const budget = useMemo(() => budgetFor(window.innerWidth, navigator.hardwareConcurrency ?? 8), []);
  const hood = useNeighbourhood(capture, frame, rings, target.id, budget.trees);
  const origin = fieldFrame?.origin ?? target.centre;
  const volcano = useVolcano(origin.lat, origin.lon);
  const { reading: liveWeather, retry: retryWeather } = useWeatherNow(origin.lat, origin.lon);
  const still = useMemo(() => reducedMotion(), []);
  const wxNow = useMemo(() => {
    if (liveWeather.status !== 'ready' || liveWeather.value.stale || !liveWeather.value.time) return null;
    const reading = toWeatherNow(liveWeather.value);
    return reading && Object.values(reading).some(v => v !== null) ? reading : null;
  }, [liveWeather]);
  const wxChoice = wxNow || liveWeather.status === 'loading' ? 'now' : manualWeather;
  useEffect(() => { if (wxNow) setWxChoice('now'); }, [wxNow]);
  const fx = useMemo(() => {
    const conditions = wxChoice === 'now' ? effectsFor(season ? null : wxNow, still) : previewWeather(wxChoice, still);
    return daylight && wxChoice !== 'night' ? { ...conditions, night: false } : conditions;
  }, [wxChoice, wxNow, still, season, daylight]);
  const demField = ground.dem.near ?? ground.dem.far;
  const elevationM = useMemo(() => {
    const elevation = demField ? heightAt(demField, origin.lat, origin.lon) : null;
    return elevation === null ? null : Math.round(elevation);
  }, [demField, origin.lat, origin.lon]);
  const nearHits = useMemo(() => {
    const features: NearFeature[] = hood.features.map((f) => ({
      layer: f.layer,
      cls: f.cls ?? '',
      name: f.name,
      ele: typeof f.props.ele === 'number' ? f.props.ele : null,
      geometry: f.geometry,
    }));
    return nearest(origin.lat, origin.lon, features, NEIGHBOURHOOD_HALF_KM);
  }, [hood.features, origin.lat, origin.lon]);
  const risk = useRisk(target.id, target.kind === 'own');
  const originHeight = demField ? heightAt(demField, origin.lat, origin.lon) : null;
  const heights = useMemo(() => {
    if (!demField || demField.z < 14 || !main) return null;
    return fieldHeights([...main.ring.map(([la, lo]) => heightAt(demField, la, lo)), originHeight]);
  }, [demField, main, originHeight]);
  const lowestGround = heights?.min ?? null;
  const [basisChoice, setBasis] = useState<FloodBasis | null>(null);
  const [fieldId, setFieldId] = useState(main?.id);
  if (fieldId !== main?.id) {
    setFieldId(main?.id);
    setFleet([]);
    setWaterPlan(null);
    setDepth(0);
    setBasis(null);
    setWxChoice('now');
  }
  React.useLayoutEffect(() => () => {
    fleet.forEach(pauseLab);
  }, [fleet]);
  const basis = basisChoice ?? floodBasis(heights?.median ?? null);
  const levelM = lowestGround === null ? null : waterLevelM(basis, depth, lowestGround);
  const floodResult = heights && levelM !== null && depth > 0 ? floodClass(heights, levelM, DEM_ERROR_M) : null;
  const floodNotes = useMemo(() => lowLyingNotes(nearHits, elevationM), [nearHits, elevationM]);
  const profile = useMemo(() => {
    return buildProfile({
      elevationM,
      slope: demField ? slopeStats(demField, origin.lat, origin.lon, NEIGHBOURHOOD_HALF_KM * 1000) : null,
      nearest: nearHits,
      volcano:
        volcano.status === 'ready' && volcano.value.volcano && volcano.value.km !== null
          ? { km: volcano.value.km, name: volcano.value.volcano.name }
          : null,
      volcanoPeak: hood.data?.volcano != null,
    });
  }, [demField, elevationM, nearHits, origin.lat, origin.lon, hood.data, volcano]);

  const run = season?.run;
  const plan = season ? run?.years[season.year]?.plan : undefined;
  const row = season && run ? engineDays(run, season.year, season.engine)[season.day] : undefined;
  const report = own?.monitoring;
  const paddy = main ? parcelReport(report, target.id, main.id) : undefined;
  const current = placed.find((p) => p.main);
  const facts = current ? fieldFacts(current.ring) : null;
  const area = facts?.areaHa ?? 0;
  const fieldName = main ? (example ? t('farmMap.sim.parcel') + ' ' + (target.fields.indexOf(main) + 1) : main.id) : '';
  const crop = example ? cropLabel(example.crop) : main?.crop;
  const runningLab = !season && fleet.length > 0;
  const route = useMemo(() => (current ? flightPath(current.ring) : []), [current]);
  const parcel = own?.spec.parcels.find((p) => p.id === main?.id);
  const plot = useMemo(() => {
    const all = placed.flatMap((p) => p.ring);
    const xs = all.map((p) => p[0]),
      zs = all.map((p) => p[1]);
    const x = Math.min(...xs),
      z = Math.min(...zs);
    return [x - 4, z - 4, Math.max(...xs) - x + 8, Math.max(...zs) - z + 8].join(' ');
  }, [placed]);
  const layerValue =
    layer === 'ndvi' ? example?.ndvi : layer === 'moisture' ? example?.moisture : layer === 'depth' ? example?.water : null;
  const color =
    layerValue == null
      ? '#b0f3bd'
      : layer === 'ndvi'
        ? layerValue < 0.5
          ? '#f2b651'
          : '#68e69b'
        : layer === 'moisture'
          ? layerValue < 20
            ? '#f2b651'
            : '#61ccf1'
          : layerValue < 0
            ? '#e9b75c'
            : '#7daafc';
  useEffect(() => {
    if (season && fleet.length) {
      setFleet([]);
    }
  }, [season, fleet]);
  useEffect(() => () => detach.current(), []);
  useEffect(() => {
    const stop = () => fleet.forEach(pauseLab);
    if (mini || lost || guideOpen) stop();
    document.addEventListener('visibilitychange', stop);
    return () => document.removeEventListener('visibilitychange', stop);
  }, [mini, lost, guideOpen, fleet]);
  const v = row?.vars ?? {};
  const ponded = num(v.ponded_mm?.value);
  const cover = num(v.canopy_cover?.value);
  const dvs = num(v.dvs?.value);
  const irrigation = num(v.irrigation_mm?.value);
  const inflow = num(row?.balance?.in_mm);
  const rain = inflow !== null && irrigation !== null ? inflow - irrigation : null;
  const sprayed = Boolean(plan?.events.some((e) => e.kind === 'spray' && e.date === row?.date));

  const layouts = useMemo(() => {
    return placed.map((p): { placed: PlacedField; layout: FieldLayout; seasonal: boolean } => {
      const seasonal = Boolean(plan) && p.field.id === season?.parcelId;
      const layout = fieldLayout(p.ring, {
        bundWidthM: BUND_WIDTH_M,
        trenchWidthCm: seasonal && plan?.trench && plan.fish ? plan.trench.width_cm : null,
        realSpacingM: seasonal && plan?.hills_per_m2 ? 1 / Math.sqrt(plan.hills_per_m2) : null,
        maxPlants: seasonal || p.main ? budget.rice : budget.riceOther,
      });
      return { placed: p, layout, seasonal };
    });
  }, [placed, plan, season?.parcelId, budget]);

  const mainLayout = layouts.find((l) => l.placed.main) ?? layouts[0];
  const extent = mainLayout?.layout.extent ?? 40;
  const baseY = (id: string) => {
    const i = placed.findIndex((p) => p.field.id === id);
    return i >= 0 ? (ground.padHeights[i] ?? 0) : 0;
  };
  const illustrated = Boolean(example && !mapped && current && depth === 0 && !waterPlan && wxChoice === 'now' && daylight);
  const showFields = illustrated || boundaries || measures || !!runningLab || !!waterPlan || depth > 0 || !!season;
  const art = useMemo(
    () => ({
      id: target.id,
      crop: example?.crop ?? '',
      rings: fieldRings,
      selected: placed.findIndex((p) => p.main),
      color: layerValue == null ? '#fff4ae' : color,
    }),
    [target.id, example, fieldRings, placed, color, layerValue],
  );
  const at = illustrated ? levelGround : ground.groundAt;
  const mainBase = mainLayout && !illustrated ? baseY(mainLayout.placed.field.id) : 0;

  const when = useMemo(() => {
    if (row) return new Date(Date.parse(`${row.date}T00:00:00Z`) + (12 - origin.lon / 15) * 3_600_000);
    return new Date();
  }, [row, origin.lon]);
  const clockSun = frame ? sunAt(origin.lat, origin.lon, when) : { elevationDeg: 45, azimuthDeg: 180 };
  const sun =
    fx.night === true
      ? { ...clockSun, elevationDeg: Math.min(clockSun.elevationDeg, NIGHT_SUN_DEG) }
      : fx.preview || daylight
        ? { ...clockSun, elevationDeg: Math.max(clockSun.elevationDeg, PREVIEW_SUN_DEG) }
        : clockSun;
  const sunPos = sunPosition(sun, 200);
  const lightPos = sunPosition(
    { elevationDeg: Math.max(sun.elevationDeg, MIN_LIGHT_ELEVATION_DEG), azimuthDeg: sun.azimuthDeg },
    200,
  );
  const fogColor = fx.night === true ? REPLICA_COLOR.night : REPLICA_COLOR.sky;
  const fogAmount = fogDensity(FAR_HALF_KM * 1000) * fogScale(fx);
  const ext = extent;
  const overviewPoints = useMemo(() => fieldRings.flat(), [fieldRings]);
  const framingPoints = sharedFrame || illustrated ? overviewPoints : (current?.ring ?? overviewPoints);
  const framing = useMemo<Framing>(() => {
    const points = framingPoints;
    if (!points.length) return { centre: [0, 0], span: MIN_FRAMING_SPAN_M };
    const xs = points.map((p) => p[0]);
    const zs = points.map((p) => p[1]);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), MIN_FRAMING_SPAN_M);
    return { centre: [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...zs) + Math.min(...zs)) / 2], span };
  }, [framingPoints]);
  const cameraBase = eye ? mainBase : at(...framing.centre);
  useEffect(() => {
    if (mini) {
      root.current?.querySelector<HTMLButtonElement>('.fv-restore')?.focus();
      return;
    }
    if (!guideOpen) closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key !== 'Escape') return;
      if (guideOpen) {
        setGuideOpen(false);
      } else if (expanded) setExpanded(false);
      else if (!document.fullscreenElement) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, guideOpen, mini, expanded]);

  const onCreated = (state: RootState) => {
    detach.current();
    detach.current = attachContextLossRecovery(state.gl.domElement, {
      onLost: () => setLost(true),
      onRestored: () => setLost(false),
    });
  };

  const ready = illustrated || (!ground.pending && hood.status !== 'loading');
  const height = heightLine(profile.chips.find((c) => c.key === 'elevation')?.value ?? null);
  const landLine =
    ground.status === 'loading'
      ? ''
      : [t(terrainKey(profile.terrain)), height ? t(HEIGHT_KEY[height.kind], { m: height.m }) : null].filter(Boolean).join(' · ');
  const nearby = profile.chips.filter((c) => c.key !== 'elevation' && c.key !== 'slope' && c.value !== null);
  const awayText = (c: Chip) => {
    const label = c.name ? `${t(CHIP_LABEL[c.key])}: ${c.name}` : t(CHIP_LABEL[c.key]);
    const d = distanceWord(c.value ?? 0);
    if (d.kind === 'edge') return t('farmMap.farmView.edge', { label });
    return d.kind === 'metres'
      ? t('farmMap.farmView.awayM', { label, m: d.value })
      : t('farmMap.farmView.away', { label, km: d.value });
  };
  const dryRun = !main || (Boolean(season) && !plan);

  return (
    <div
      ref={root}
      className={[
        'aq-fm-replica',
        'fv-workspace',
        mini ? 'is-mini' : '',
        expanded ? 'is-expanded' : '',
        panel ? 'has-panel' : '',
        runningLab ? 'has-flight' : '',
        season ? 'has-season' : '',
      ].join(' ')}
      role={mini ? 'region' : 'dialog'}
      aria-label={t('farmMap.farmView.title')}
      data-ready={ready ? 'true' : 'false'}
      data-terrain={profile.terrain}
      data-imagery={illustrated ? 'illustration' : ground.zoom ?? (ground.pending ? 'loading' : 'unavailable')}
      data-volcanic={profile.volcanic ? 'true' : 'false'}
    >
      <div className="fv-scene" inert={mini || guideOpen}>
        <CanvasErrorBoundary
          fallback={(reset) => (
            <div className="aq-fm-replica-empty">
              <p>{t('farmMap.replica.crashed')}</p>
              <button type="button" className="aq-btn aq-btn-secondary" onClick={reset}>
                {t('farmMap.replica.reload')}
              </button>
            </div>
          )}
        >
          <Canvas
            aria-hidden="true"
            frameloop={mini ? 'demand' : 'always'}
            flat
            shadows
            gl={{ logarithmicDepthBuffer: true }}
            dpr={[1, budget.dprMax]}
            camera={{
              position: [
                framing.centre[0] + framing.span * 0.45,
                framing.span * OVERVIEW_HEIGHT,
                framing.centre[1] + framing.span * OVERVIEW_BACK,
              ],
              fov: 42,
              near: 0.3,
              far: 40000,
            }}
            onCreated={onCreated}
          >
            {illustrated ? (
              <>
                <color attach="background" args={['#c7deda']} />
                <fogExp2 attach="fog" args={['#dce5d3', 0.1674 / framing.span]} />
                <hemisphereLight args={['#fffee8', '#967546', 1.46]} />
                <directionalLight
                  position={[-105, 135, 54]}
                  color="#fff0c9"
                  intensity={2.18}
                  castShadow
                  shadow-mapSize={[2048, 2048]}
                  shadow-camera-left={-framing.span}
                  shadow-camera-right={framing.span}
                  shadow-camera-top={framing.span}
                  shadow-camera-bottom={-framing.span}
                  shadow-camera-far={1600}
                  shadow-bias={-0.00018}
                  shadow-normalBias={0.04}
                />
                <IllustratedFarm farm={art} pick={(i) => onSelect(placed[i].field.id)} />
              </>
            ) : (
              <>
                <color attach="background" args={[fogColor]} />
                <fogExp2 attach="fog" args={[fogColor, fogAmount]} />
                <Sky
                  distance={450000}
                  sunPosition={sunPos}
                  turbidity={6 + 12 * fx.cloud}
                  rayleigh={1.6 - 0.8 * fx.cloud}
                  mieCoefficient={0.006}
                  mieDirectionalG={0.8}
                />
                <hemisphereLight args={[REPLICA_COLOR.hemiSky, REPLICA_COLOR.hemiGround, 0.8 * lightScale(fx)]} />
                <directionalLight
                  position={lightPos}
                  intensity={(sun.elevationDeg > -6 ? 2.2 : 0.5) * lightScale(fx)}
                  color={sun.elevationDeg < 12 ? REPLICA_COLOR.sunLow : REPLICA_COLOR.sunDay}
                  castShadow
                  shadow-mapSize={[2048, 2048]}
                  shadow-camera-left={-framing.span}
                  shadow-camera-right={framing.span}
                  shadow-camera-top={framing.span}
                  shadow-camera-bottom={-framing.span}
                  shadow-camera-far={900}
                />
                <GroundPatches patches={ground.patches} pick={point => {
                  if (!showFields) return;
                  const hit = placed.find(p => inside(point, p.ring));
                  if (hit && !hit.main) onSelect(hit.field.id);
                }} />
                {hood.data && ground.status !== 'loading' ? (
                  <Neighbourhood data={hood.data} groundAt={ground.groundAt} />
                ) : null}
                <Weather seed={target.id} fx={fx} lowPower={budget.weak} centre={framing.centre} baseY={mainBase} />
                {depth > 0 && levelM !== null && originHeight !== null ? (
                  <WaterPlane y={waterSceneY(levelM, originHeight)} />
                ) : null}
                {waterPlan && placed.find((p) => p.main) ? (
                  <TrenchRing ring={placed.find((p) => p.main)!.ring} plan={waterPlan} groundAt={ground.groundAt} />
                ) : null}
                {plan && layouts.filter(l => l.seasonal).map(({ placed: p, layout }) => {
                  const stage = stageForDvs(dvs);
                  const waterY = ponded !== null && ponded > 0 ? ponded / 1000 : null;
                  const weeds = weedDensity(plan.events, row?.date ?? '');
                  const weedPoints =
                    weeds > 0
                      ? layout.points.filter(
                          (_, i) =>
                            i %
                              Math.max(
                                1,
                                Math.round(layout.points.length / Math.min(budget.weeds, (weeds * layout.area) / 50)),
                              ) ===
                            0,
                        )
                      : [];
                  return (
                    <FieldLayer
                      key={p.field.id}
                      layout={layout}
                      textures={textures}
                      baseY={baseY(p.field.id)}
                      bundM={plan.bund_height_cm / 100}
                      waterY={waterY}
                      wet={waterY !== null}
                      trenchDepthCm={plan.trench ? plan.trench.depth_cm : null}
                      stage={stage}
                      plantScale={dvs === null ? 0 : 0.7 + 0.3 * (cover ?? 0.5)}
                      weedPoints={weedPoints}
                      lod={layout.points.length > LOD1_ABOVE ? 1 : 0}
                      rainOn={rain !== null && rain > 1}
                      sprayed={sprayed}
                    />
                  );
                })}
                {showFields && placed.map(
                  (p) =>
                    p.ring.length >= 3 && (
                      <FieldSurface
                        key={p.field.id}
                        ring={p.ring}
                        groundAt={ground.groundAt}
                        active={p.main}
                        color={color}
                      />
                    ),
                )}
              </>
            )}
            {showFields && current && <FieldPin ring={current.ring} groundAt={at} pin={pin} />}
            {measures && current && (
              <FieldAnnotations
                fields={[{ id: current.field.id, ring: current.ring, main: true, stage: current.field.stage }]}
                groundAt={at}
                example={!!example && !target.outline}
              />
            )}
            {runningLab && current && fleet.map((lab, index) => (
              <Equipment key={index} selected={index === pilot} lab={lab} ring={current.ring} groundAt={at} size={framing.span} />
            ))}
            <OrbitControls
              makeDefault
              target={[framing.centre[0], cameraBase, framing.centre[1]]}
              maxPolarAngle={eye ? Math.PI / 2 : Math.PI / 2.1}
              minDistance={eye ? 1 : Math.max(5, ext * 0.1)}
              maxDistance={MAX_VIEW_DISTANCE_M}
            />
            <ViewPreset
              key={reset}
              eye={eye}
              ring={eye ? (current?.ring ?? framingPoints) : framingPoints}
              framing={framing}
              baseY={cameraBase}
              ready={illustrated || ground.status !== 'loading'}
              groundAt={at}
            />
            <CameraLimits eye={eye} groundAt={at} />
            <CameraOffset panel={panel} mini={mini} zoom={zoom} />
            <DrawStats />
          </Canvas>
        </CanvasErrorBoundary>
        {showFields && current && !measures && !eye && !mini && !runningLab && !season && (
          <span className="fv-pin" ref={pin}>
            {fieldName} · {area.toFixed(2)} ha
          </span>
        )}
      </div>
      {mini && (
        <button type="button" className="fv-restore" onClick={() => onMini(false)}>
          <Maximize size={15} />
          {t('fieldLab.restore')} · {target.label}
        </button>
      )}
      <header className="fv-head" inert={mini || guideOpen}>
        <button ref={closeRef} type="button" className="fv-back" aria-label={t('fieldLab.back')} onClick={() => leave(onClose)}>
          <ArrowLeft size={18} />
          <span>{t('farmMap.top.map')}</span>
        </button>
        <div className="fv-name">
          <strong>{target.label}</strong>
          <small>
            {runningLab
              ? t('fieldLab.simulation')
              : season
                ? season.engine + ' · ' + (row?.date ?? '—')
                : t('farmMap.farmView.title')}{' '}
            · {main?.id ?? target.id}
          </small>
        </div>
        <button
          type="button"
          className="aq-icon-btn"
          aria-pressed={measures}
          title={t('farmMap.farmView.measures')}
          aria-label={t('farmMap.farmView.measures')}
          onClick={() => setMeasures(!measures)}
        >
          <Ruler size={18} />
        </button>
        <button
          type="button"
          className="aq-icon-btn"
          aria-label={t('farmMap.view.details')}
          aria-expanded={panel}
          onClick={() => setPanel(!panel)}
        >
          <PanelLeft size={18} />
        </button>
        <button
          type="button"
          className="aq-icon-btn fv-help"
          aria-label={t('farmMap.farmView.help')}
          title={t('farmMap.farmView.help')}
          onClick={() => setGuideOpen(true)}
        >
          <CircleHelp size={17} />
        </button>
        <button
          type="button"
          className="aq-icon-btn"
          aria-label={t('fieldLab.mini')}
          title={t('fieldLab.mini')}
          onClick={() => leave(() => onMini(true))}
        >
          <Minus size={18} />
        </button>
        <button
          type="button"
          className="aq-icon-btn"
          aria-label={t('fieldLab.full')}
          title={t('fieldLab.full')}
          aria-pressed={full || expanded}
          onClick={() => void toggleFull()}
        >
          {full || expanded ? <Minimize size={16} /> : <Maximize size={16} />}
        </button>
        <button
          type="button"
          className="aq-icon-btn fv-close"
          aria-label={t('farmMap.farmView.close')}
          title={t('fieldLab.back')}
          onClick={() => leave(onClose)}
        >
          <X size={19} />
        </button>
      </header>
      <div className="fv-camera" inert={mini || guideOpen}>
        <button
          type="button"
          className="aq-icon-btn"
          aria-label={t('farmMap.ctl.zoomIn')}
          title={t('farmMap.ctl.zoomIn')}
          onClick={() => {
            zoom.current = 0.76;
          }}
        >
          <Plus size={18} />
        </button>
        <button
          type="button"
          className="aq-icon-btn"
          aria-label={t('farmMap.ctl.zoomOut')}
          title={t('farmMap.ctl.zoomOut')}
          onClick={() => {
            zoom.current = 1.32;
          }}
        >
          <Minus size={18} />
        </button>
        <button
          type="button"
          className="aq-icon-btn"
          aria-label={t('farmMap.replica.overview')}
          title={t('farmMap.replica.overview')}
          onClick={() => {
            setEye(false);
            setReset((n) => n + 1);
          }}
        >
          <Focus size={18} />
        </button>
        <button
          type="button"
          className="aq-icon-btn"
          aria-pressed={eye}
          title={t('farmMap.replica.eye')}
          aria-label={t('farmMap.replica.eye')}
          onClick={() => setEye(!eye)}
        >
          {eye ? <MapIcon size={18} /> : <Eye size={18} />}
        </button>
        <button
          type="button"
          className="aq-icon-btn"
          aria-pressed={daylight}
          title={t('fieldLab.day')}
          aria-label={t('fieldLab.day')}
          onClick={() => { setDaylight(!daylight); setWxChoice('now'); }}
        >
          <Sun size={18} />
        </button>
      </div>
      <aside className="aq-fm-replica-hud fv-panel" inert={mini || guideOpen || !panel}>
        <div key={main?.id}>
          <nav className="fv-tabs">
            <button type="button" aria-pressed={tab === 'field'} onClick={() => setTab('field')}>
              <FarmMark name="agronomy" size={17} />
              {t('farmMap.sim.parcel')}
            </button>
            <button type="button" aria-pressed={tab === 'forecast'} onClick={() => setTab('forecast')}>
              <FarmMark name="forecast" size={17} />
              {t('fieldLab.forecast')}
            </button>
            <button type="button" aria-pressed={tab === 'market'} onClick={() => setTab('market')}>
              <FarmMark name="market" size={17} />
              {t('fieldLab.market')}
            </button>
          </nav>
          {runningLab && <FlightControls index={pilot} select={setPilot} fleet={fleet} route={route} configure={setFleet} dock={dock} disabled={lost || mini || guideOpen} />}
          {main && facts && tab === 'field' && (
            <>
              <div className="fv-path">
                {example ? [example.country, example.town, fieldName].join('  /  ') : target.id + '  /  ' + fieldName}
              </div>
              <svg className="fv-outline" viewBox={plot} aria-hidden="true">
                {placed.map((p) => {
                  const [x, z] = centroid(p.ring);
                  return (
                    <g key={p.field.id} onClick={() => !p.main && onSelect(p.field.id)}>
                      <polygon points={p.ring.join(' ')} className={p.main ? 'is-active' : ''} />
                      {example && (
                        <text
                          x={x}
                          y={z}
                          fill="white"
                          fontWeight="700"
                          fontSize={Math.sqrt(fieldFacts(p.ring).areaHa) * 29}
                          textAnchor="middle"
                          dominantBaseline="central"
                          pointerEvents="none"
                        >
                          {target.fields.indexOf(p.field) + 1}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
              <h3>{[crop, fieldName].filter(Boolean).join(' · ')}</h3>
              <span>{t('farmMap.farmView.sizeLine', { ha: totalHa.toFixed(totalHa >= 10 ? 1 : 2), n: placed.length })}</span>
              <div className="fv-line">
                <span>{fieldName}</span>
                <b>{area.toFixed(2)} ha</b>
              </div>
              <div className="fv-line">
                <span>{t('farmMap.farmView.measures')}</span>
                <b>
                  {Math.round(facts.lengthM)} × {Math.round(facts.widthM)} m
                </b>
              </div>
              {main.stage && <b>{main.stage}</b>}
            </>
          )}
          {own?.seed && <strong>{t('farmMap.own.demoContract')}</strong>}
          {target.kind === 'example' && <p>{t(target.outline ? 'farmMap.farmView.exampleReal' : 'farmMap.farmView.example')}</p>}

          <div className="fv-block" hidden={tab !== 'field'}>
            {example && (
              <button
                className="fv-terrain"
                type="button"
                onClick={() => {
                  if (!illustrated) {
                    setDepth(0);
                    setWaterPlan(null);
                    setWxChoice('now');
                    setDaylight(true);
                  }
                  setMapped(illustrated);
                }}
              >
                {illustrated ? t('farmMap.top.satellite') : t('farmMap.farm.illustrative')}
              </button>
            )}
            {example && (
              <>
                {!illustrated && (
                  <label>
                    {t('farmMap.layer.bounds')}
                    <input type="checkbox" checked={showFields} disabled={!!runningLab || measures || !!waterPlan || depth > 0}
                      onChange={e => setBoundaries(e.target.checked)} />
                  </label>
                )}
                <label>
                  {t('fieldLab.layer')}
                  <select value={layer} onChange={(e) => { setLayer(e.target.value); setBoundaries(true); }}>
                    <option value="crop">{crop}</option>
                    <option value="ndvi">{t('farmMap.farm.ndvi')}</option>
                    <option value="moisture">{t('farmMap.farm.moisture')}</option>
                    <option value="depth" disabled={example.water === null}>
                      {t('farmMap.farm.waterLevel')}
                    </option>
                  </select>
                </label>
                {layerValue != null && (
                  <b>
                    <i style={{ background: color }} />
                    {t('fieldLab.example')} · {layerValue} {layer === 'depth' ? 'cm' : layer === 'moisture' ? '% vol' : 'NDVI'}
                    {' · '}
                    {t('farmMap.decide.verify')}
                  </b>
                )}
              </>
            )}
            {own && <Sensors target={target} field={main} paddy={paddy} />}
            {own && main && <RemoteLayers farm={own.id} field={main.id} />}
            {!ready ? (
              <span className="aq-fm-replica-load">
                <Loader size={12} aria-hidden="true" /> {t('farmMap.farmView.loading')}
              </span>
            ) : null}
            {dryRun ? <span>{t('farmMap.replica.noBoundary')}</span> : null}

            {plan && row ? (
              <>
                {ponded !== null && (
                  <span>
                    {t('farmMap.replica.water', { mm: Math.round(ponded), bund: Math.round(plan.bund_height_cm * 10) })}
                  </span>
                )}
                {plan.trench && plan.fish ? (
                  <span>{t('farmMap.replica.trench', { depth: plan.trench.depth_cm, width: plan.trench.width_cm })}</span>
                ) : null}
                {rain !== null && rain > 1 ? <span>{t('farmMap.replica.rain', { mm: Math.round(rain) })}</span> : null}
                {sprayed ? <span>{t('farmMap.replica.spray')}</span> : null}
              </>
            ) : null}

            {!illustrated && (hood.status === 'partial' || ground.partial) ? <span>{t('farmMap.farmView.partial')}</span> : null}
            {!illustrated && ground.status === 'flat' ? <span>{t('farmMap.farmView.terrainFailed')}</span> : null}
            {!illustrated && ground.imageryFailed ? <span>{t('farmMap.replica.imageryFailed')}</span> : null}
            {lost ? <span>{t('farmMap.replica.paused')}</span> : null}
            <details>
              <summary>
                <Info size={13} aria-hidden="true" /> {t('farmMap.farmView.about')}
              </summary>
              <div>
                {landLine && <span>{landLine}</span>}
                {nearby.map((c) => (
                  <span key={c.key}>{awayText(c)}</span>
                ))}
                {profile.chips.map((c) => (
                  <span key={c.key}>
                    {chipText(c, t(CHIP_LABEL[c.key] ?? 'farmMap.farm.elevation'))} · {c.reason ?? c.source}
                  </span>
                ))}
                {plan && row ? <span>{t('farmMap.replica.design', { bund: plan.bund_height_cm })}</span> : null}
                {plan && row ? <span>{t('farmMap.replica.plantSize')}</span> : null}
                {illustrated || season ? <span>{t('farmMap.replica.flat')}</span> : null}
              </div>
            </details>
            <WeatherPanel
              live={liveWeather}
              reading={wxNow}
              retry={retryWeather}
              choice={wxChoice}
              onChoice={setWxChoice}
            />
            {plannerEnabled && main && /rice|paddy/i.test(main.crop ?? '') && area > 0 && area <= 10 ? (
              <PlannerPanel
                lat={origin.lat}
                lon={origin.lon}
                areaHa={fieldFacts(placed.find((p) => p.main)?.ring ?? []).areaHa}
                perimeterM={fieldFacts(placed.find((p) => p.main)?.ring ?? []).perimeterM}
                rice={/rice|paddy/i.test(main.crop ?? '')}
                tempC={wxNow?.temperature_2m ?? null}
                onPlan={setWaterPlan}
              />
            ) : null}
            <FloodPanel
              own={target.kind === 'own'}
              risk={risk}
              notes={floodNotes}
              depth={depth}
              onDepth={value => { setDepth(value); if (value > 0) setWaterPlan(null); }}
              heights={heights}
              basis={basis}
              onBasis={setBasis}
              result={floodResult}
              errorM={DEM_ERROR_M}
            />
            {onOps && (
              <button className="aq-btn aq-btn-secondary" type="button" onClick={() => leave(onOps)}>
                {t('farmMap.common.openMonitor')}
              </button>
            )}
            <button type="button" className="aq-btn aq-btn-secondary" onClick={() => leave(onDetails)}>
              {t('farmMap.view.details')}
            </button>
          </div>
          {tab === 'forecast' && (
            <div className="fv-block">
              {own && main && <Forecast paddy={paddy} report={report?.farm_id === target.id ? report : undefined} />}
              {season && run && <ReplicaModels run={run} year={season.year} />}
              {parcel && !season && <SeasonSection farmId={target.id} parcels={[parcel]} onPlay={onPlay} />}
              {example && (
                <span>
                  {t('farmMap.own.forecast')} · {t('farmMap.common.unavailable')}
                </span>
              )}
              <WeatherBlock key={main?.id} lat={origin.lat} lon={origin.lon} forecastOnly />
              {own && <ModelResults key={target.id} farmId={target.id} />}
            </div>
          )}
          <div className="fv-block" hidden={tab !== 'market'}>
            {tab === 'market' && example && <Benchmark farm={example} />}
            {tab === 'market' && own && <MarketStrip />}
            {onMarket && (
              <button type="button" className="aq-btn aq-btn-secondary" onClick={() => leave(onMarket)}>
                {t('farmMap.market.sell')}
              </button>
            )}
            {onRoute && (
              <button type="button" className="aq-btn aq-btn-secondary" onClick={() => leave(onRoute)}>
                {t('farmMap.farm.routeMarket')}
              </button>
            )}
            {own && (
              <button type="button" className="aq-btn aq-btn-secondary" onClick={() => leave(onDetails)}>
                {t('farmMap.view.details')}
              </button>
            )}
            {area > 0 && <Impact ha={area} />}
          </div>
        </div>
      </aside>
      {main && !season && (
        <div className="fv-dock" inert={guideOpen || mini}>
          <div ref={setDock} />
          <div className="fv-line">
            <select aria-label={t('farmMap.sim.parcel')} value={main.id} onChange={(e) => onSelect(e.target.value)}>
              {placed.map((p, i) => (
                <option key={p.field.id} value={p.field.id}>
                  {example ? t('farmMap.sim.parcel') + ' ' + (i + 1) : p.field.id}
                </option>
              ))}
            </select>
            <span>{area.toFixed(2)} ha</span>
            {route.length > 0 && (
              <button
                type="button"
                className="fv-start"
                aria-pressed={!!runningLab}
                onClick={() => {
                  if (runningLab) {
                    setFleet([]);
                    return;
                  }
                  const next = makeLab(route);
                  next.running = !still && !lost;
                  setPilot(0);
                  setFleet([next]);
                  setPanel(true);
                  setDepth(0);
                  setMeasures(false);
                  setEye(false);
                  setReset((n) => n + 1);
                }}
              >
                <FarmMark name="drone" size={19} />
                {t(runningLab ? 'fieldLab.exit' : 'fieldLab.drone')}
              </button>
            )}
          </div>
        </div>
      )}
      {timeline && (
        <div className="fv-season" inert={guideOpen || mini}>
          {timeline}
        </div>
      )}
      <div className="aq-fm-replica-credits">
        {illustrated ? (
          <span>
            {t('fieldLab.day')} · {t('fieldLab.example')}
          </span>
        ) : (
          <>
            {hood.data ? <span>{OMT_ATTRIBUTION}</span> : null}
            {demField && <span>{demField.z === 14 ? RELIEF_ATTRIBUTION : 'AWS Terrain Tiles (SRTM, GMTED, ETOPO) · z' + demField.z}</span>}
            {!!hood.data?.buildings.length && <span>{t('farmMap.farmView.buildings')}</span>}
            {ground.zoom !== null ? <span>{SAT_ATTRIBUTION}</span> : null}
            {ground.pending ? <span role="status">{t('farmMap.farmView.loading')}</span> : null}
            {ground.imageryFailed ? <span role="status">{t('farmMap.replica.imageryFailed')}</span> : null}
          </>
        )}
        {target.kind === 'example' ? (
          <span>
            {target.outline ? t('farmMap.replica.osmOutline', { id: target.outline }) : t('farmMap.replica.illustrative')}
          </span>
        ) : null}
      </div>
      {guideOpen && !mini ? <FarmViewGuide onClose={closeGuide} /> : null}
    </div>
  );
};
