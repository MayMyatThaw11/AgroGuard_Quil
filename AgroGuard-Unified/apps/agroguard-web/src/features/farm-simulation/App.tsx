import React, { Suspense, lazy, useState, useEffect } from 'react';
import { ASEAN_PRESETS, organicPremiumPerHa } from './data/presets';
import type { AseanPreset, CommitRecord, GoogleEarthLandParcel } from './types';
import './components/fieldsim/fieldWorkspace.css';
import { FarmMenu } from './components/FarmMenu';
import { ActivityBar, type ActivityDestination } from './components/ActivityBar';
import { ScenarioDesk,useCaseSelection } from './components/ScenarioDesk';
import { Sidebar } from './components/Sidebar';
import { CodeEditor } from './components/CodeEditor';
import { StatusBar } from './components/StatusBar';
import { BrainVault } from './components/BrainVault';
import { GitLedger } from './components/GitLedger';
import { ContextInspector } from './components/ContextInspector';
import { ContextToolbar, WorkPanel, useCompactLayout } from './components/ContextToolbar';
import { ModelResults } from './components/fieldsim/ModelResults';
import { ScenarioChecks } from './components/ScenarioChecks';
import { useLang } from './lib/i18n';
import { useContractLint } from './lib/useContractLint';
import { exampleInputLine } from './lib/scenarioReport';
import './components/workbench.css';
import { SimulationTimeline } from './components/SimulationTimeline';
import { OutputDrawer, type OutputDrawerTab } from './components/OutputDrawer';
import { CommandPalette } from './components/CommandPalette';
import { IntuitiveTourModal } from './components/IntuitiveTourModal';
import { GoogleEarthImportModal } from './components/GoogleEarthImportModal';
import { AgentStudio } from './components/AgentStudio';
import { ChunkBoundary } from './components/ChunkBoundary';
import { ViewFailed } from './components/ViewFailed';
import { askedPlace, farmPlace, fieldFeature, type FarmBookmark, type FarmPlace } from './lib/farmIdentity';
import { activeSession } from './lib/session';
import { useFarmList } from './lib/useFarmList';
const FarmMapView = lazy(() => import('./components/farmmap/FarmMapView').then((module) => ({ default: module.FarmMapView })));
const FarmOpsView = lazy(() => import('./components/ops/FarmOpsView').then((module) => ({ default: module.FarmOpsView })));
const PaddySettingsView = lazy(() => import('./components/paddy/PaddySettingsView').then((module) => ({ default: module.PaddySettingsView })));
const FleetMonitorView = lazy(() => import('./components/fleet/FleetMonitorView').then((module) => ({ default: module.FleetMonitorView })));
const AgronomyView = lazy(() => import('./components/agronomy/AgronomyView').then((module) => ({ default: module.AgronomyView })));
const WorkflowDAG = lazy(() => import('./components/WorkflowDAG').then((module) => ({ default: module.WorkflowDAG })));
const AttentionStrip = lazy(() => import('./components/admin/AttentionStrip').then((module) => ({ default: module.AttentionStrip })));
const AdminPanel = lazy(() => import('./components/admin/AdminPanel').then((module) => ({ default: module.AdminPanel })));
const TwinWorkspace = lazy(() => import('./components/twin/TwinWorkspace').then((module) => ({ default: module.TwinWorkspace })));
import { REAL_WORLD_EARTH_PARCELS } from './lib/googleEarth';
import { DEFAULT_VIEW } from './lib/viewMemory';
import { DEMO_FARM_ID, INITIAL_AI_AGENTS } from './lib/agents/agentSystem';
import { deriveReplayMetrics, SEASON_DAYS } from './lib/metrics';
import { buildRecordHash } from './lib/hash';
import { useTheme } from './lib/useTheme';
import { getTerritoryProfile, runSim } from './lib/api';
import { notifyParent, planToken, runBlock, type RunBlock } from './lib/quota';
import { RunLocked } from './components/RunLocked';
import { ChevronRight } from 'lucide-react';

export const App: React.FC = () => {
  const { theme, toggle: toggleTheme } = useTheme();
  const [activePreset, setActivePreset] = useState<AseanPreset>(ASEAN_PRESETS[0]);
  const [activeDestination, setActiveDestination] = useState<ActivityDestination>(DEFAULT_VIEW.destination);
  const [activeView, setActiveView] = useState<string>(DEFAULT_VIEW.view);
  const activeFile = activePreset.id + '_field_01.agri';
  const [selection, setSelection] = useState('');
  const [jump, setJump] = useState<{ line: number } | null>(null);
  const compact = useCompactLayout('(max-width: 879px)');
  const overlayInspector = useCompactLayout('(max-width: 1399px)');
  const [currentDay, setCurrentDay] = useState<number>(42);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [runPending, setRunPending] = useState<boolean>(false);
  const [runBlockReason, setRunBlock] = useState<RunBlock>(null);
  const [isFetchingData, setIsFetchingData] = useState<boolean>(false);
  const [isSplitView, setIsSplitView] = useState<boolean>(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [isTourOpen, setIsTourOpen] = useState<boolean>(false);
  const [activityBarOpen, setActivityBarOpen] = useState<boolean>(true);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [outputDrawerOpen, setOutputDrawerOpen] = useState<boolean>(false);
  const [outputDrawerTab, setOutputDrawerTab] = useState<OutputDrawerTab>('problems');
  const [timelineSpeed, setTimelineSpeed] = useState<1 | 2 | 4>(1);

  // Google Earth Land Import State
  const [importedParcel, setImportedParcel] = useState<GoogleEarthLandParcel>(REAL_WORLD_EARTH_PARCELS[0]);
  const [isGoogleEarthModalOpen, setIsGoogleEarthModalOpen] = useState<boolean>(false);

  const windSpeedMs = importedParcel.weather.windSpeedMs;

  // FastMCP Hardware States
  const [mcpValveOpen, setMcpValveOpen] = useState<boolean>(false);
  const [sluiceGateHeight, setSluiceGateHeight] = useState<number>(45);
  const [droneSimulated, setDroneSimulated] = useState<boolean>(false);

  // Initial code template
  const [codeText, setCodeText] = useState<string>(generateAgriCode(ASEAN_PRESETS[0], false));
  const report = useContractLint(codeText);
  const my = useLang() === 'my';
  const initialDraft = React.useRef(codeText);
  const replaceDraft = (draft: string) => {
    if (codeText !== initialDraft.current && draft !== codeText &&
      !window.confirm(my ? 'မသိမ်းရသေးသော မူကြမ်းကို အစားထိုးမလား။' : 'Replace the unsaved editor draft?')) return false;
    initialDraft.current = draft;
    setCodeText(draft);
    setJump(null);
    return true;
  };
  const [dataFreshness, setDataFreshness] = useState<string | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin === window.location.origin && event.source === window.parent && event.data?.type === 'aq:plan-changed') {
        setRunBlock(null);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  const hasLintError = report.status === 'ready' ? report.tone === 'error' : exampleInputLine(codeText) > 0;

  // Keep OutputDrawer closed on startup so the 3D diorama canvas is fully unobstructed;
  // agronomists can toggle it anytime via ⌘J or clicking the status bar error badge.

  // Global Keyboard Shortcuts (⌘K, ⌘B, ⌘⌥B, ⌘I, ⌘J)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsCommandPaletteOpen(open => !open);
      } else if (modifier && event.altKey && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        setActivityBarOpen(open => !open);
      } else if (modifier && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        setSidebarOpen(open => !open);
      } else if (modifier && event.key.toLowerCase() === 'i') {
        event.preventDefault();
        setInspectorOpen(open => !open);
      } else if (modifier && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setOutputDrawerOpen(open => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const exportWorkspace = () => {
    const snapshot = JSON.stringify({
      schemaVersion: 2, mode: 'demo', farm: place, draftFile: activeFile, codeText,
      ...(training ? { activePreset } : {}),
      currentDay, ledger: commits, exportedAt: new Date().toISOString()
    }, null, 2);
    const url = URL.createObjectURL(new Blob([snapshot], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${place.farmId}-demo-workspace.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const [commits, setCommits] = useState<CommitRecord[]>([]);

  // Load real commits from the backend append-only ledger when reachable;
  // leave the ledger view empty rather than fabricating entries.
  useEffect(() => {
    const ac = new AbortController();
    fetch('/api/v1/agriquill/ledger', { signal: ac.signal })
      .then(r => {
        if (r.status === 401 || r.status === 403 || !r.ok) return null;
        return r.json();
      })
      .then(body => {
        if (ac.signal.aborted) return;
        if (body && Array.isArray(body.entries)) {
          interface RawLedgerItem {
            hash?: string;
            timestamp?: string;
            kind?: string;
            payload?: { standard?: string };
          }
          setCommits(body.entries.slice(-20).reverse().map((e: RawLedgerItem) => ({
            hash: String(e.hash ?? '').replace('sha256:', '').slice(0, 7),
            author: 'Farm Simulation Ledger',
            time: String(e.timestamp ?? ''),
            message: String(e.kind ?? ''),
            standard: String(e.payload?.standard ?? ''),
            yieldDelta: ''
          })));
        }
      })
      .catch(() => {
        if (!ac.signal.aborted) setDataFreshness('ledger offline — showing empty ledger');
      });
    return () => ac.abort();
  }, []);

  // Replay metrics come from one shared derivation so the canvas, dock and
  // HUD cannot report conflicting values for the same quantity.
  const replay = deriveReplayMetrics(currentDay, mcpValveOpen);

  const handleSelectPreset = (preset: AseanPreset) => {
    if (replaceDraft(generateAgriCode(preset, exampleInputLine(codeText) > 0))) setActivePreset(preset);
  };
  const handleSelectEarthParcel = (parcel: GoogleEarthLandParcel) => {
    if (!replaceDraft(generateAgriCodeForEarth(parcel, exampleInputLine(codeText) > 0))) return;
    setImportedParcel(parcel);
    const matchingPreset = ASEAN_PRESETS.find(p => p.country.toLowerCase() === parcel.country.toLowerCase());
    if (matchingPreset) {
      setActivePreset({
        ...matchingPreset,
        lat: parcel.centroid.lat,
        lon: parcel.centroid.lon,
        region: parcel.region
      });
    }
  };

  const handleFixLint = () => {
    const index = exampleInputLine(codeText);
    if (!index || !window.confirm('Preview draft change · Line ' + index + '\nsynthetic_urea → AzollaBioCompost\nApply this example change to the in-memory draft?')) return;
    setJump({line:index});
    setCodeText(prev => {
      const line = exampleInputLine(prev);
      if (!line) return prev;
      const lines = prev.split('\n');
      lines[line - 1] = lines[line - 1].replace('synthetic_urea', 'AzollaBioCompost');
      return lines.join('\n');
    });
  };

  const runRequest = React.useRef<AbortController | null>(null);
  const cancelPlayback = () => {
    runRequest.current?.abort();
    runRequest.current = null;
    setRunPending(false);
    setIsSimulating(false);
  };
  const handleToggleSimulate = async () => {
    if (isSimulating) {
      setIsSimulating(false);
      return;
    }
    if (runPending || runRequest.current) return;
    const request = new AbortController();
    runRequest.current = request;
    setRunPending(true);
    try {
      const job = await runSim(importedParcel ? importedParcel.id : activePreset.id, SEASON_DAYS, request.signal);
      if (request.signal.aborted) return;
      setDataFreshness(`sim ${job.task_id} ${job.status} · analytic fixture model, not AquaCrop`);
      setIsSimulating(true);
      notifyParent('aq:run-complete');
    } catch (err) {
      if (request.signal.aborted) return;
      const block = runBlock(err, planToken() !== '');
      if (block) {
        setRunBlock(block);
        if (block === 'limit') notifyParent('aq:limit-reached');
      } else {
        setDataFreshness('sim offline — replay only');
        setIsSimulating(true);
      }
    } finally {
      if (runRequest.current === request) {
        runRequest.current = null;
        setRunPending(false);
      }
    }
  };

  // Stop is distinct from pause: pause preserves the replay position, stop
  // pauses and rewinds to day 1. The two are never used interchangeably.
  const handleStopReplay = () => {
    cancelPlayback();
    setCurrentDay(1);
  };

  const handleFetchSatellite = () => {
    setIsFetchingData(true);
    getTerritoryProfile(activePreset.lat, activePreset.lon)
      .then((p) => setDataFreshness(new Date().toISOString().replace('T', ' ').slice(0, 16) + `Z · soil: ${p.soil_profile.provider} · weather: ${p.weather_forecast.provider}`))
      .catch(() => setDataFreshness('offline — live providers unavailable'))
      .finally(() => setIsFetchingData(false));
  };

  const scenePanelProps = {
    isFetchingData,
    onFetchSatellite: handleFetchSatellite,
    onToggleSimulate: handleToggleSimulate,
    onStopReplay: handleStopReplay,
    onOpenView: setActiveView,
    onOpenPalette: () => setIsCommandPaletteOpen(true),
    importedParcel,
    onOpenGoogleEarthImport: () => setIsGoogleEarthModalOpen(true),
    droneSimulated,
    onToggleDrone: () => setDroneSimulated(!droneSimulated),
    mcpValveOpen,
    windSpeedMs
  };

  const field=useCaseSelection();
  const scenarioId=field.current?.context.scenario_id;
  React.useLayoutEffect(() => {
    cancelPlayback();
    return () => runRequest.current?.abort();
  }, [scenarioId, importedParcel.id, activePreset.id]);
  useEffect(()=>{
    setMcpValveOpen(false);
    setDroneSimulated(false);
    setSluiceGateHeight(0);
    setCurrentDay(1);
  },[scenarioId]);
  const handleSelectDestination = (destination: ActivityDestination,part='') => {
    if(destination!=='operations' && destination!=='spatial'){
      if(activeView==='farm-map' && farmBookmark.current){
        const mark=farmBookmark.current;
        const previous=field.current?.context;
        if(field.dirty.current && previous && (previous.farm_id!==mark.id || previous.parcel_id!==mark.field || previous.contract_hash!==(mark.contract??null))
          && !window.confirm(my ? 'လယ်ကွက်ပြောင်းပြီး ယခင်အချက်အလက်များ ဖျက်မလား။' : 'Switch fields and discard the previous scenario inputs?'))return;
        if(field.dirty.current)field.discard();
        void field.select(mark);
      }
      else if(activeView==='ops'||(activeView==='farm-map'&&field.current?.fromMap)){
        if(field.dirty.current&&!window.confirm(my ? 'မသိမ်းရသေးသော အချက်အလက်များ ဖျက်ပြီး လယ်ကွက်ရွေးမလား။' : 'Clear unsaved inputs and choose a field?'))return;
        if(field.dirty.current)field.discard();
        void field.select(null);
      }
      else if(field.current?.target.kind==='own'){
        const {target,context}=field.current;
        void field.select({kind:'own',id:target.id,field:context.parcel_id,contract:target.contract});
      }
    }
    else if(picked && activeDestination!=='operations'){
      const mark=farmBookmark.current;
      const open=!!mark?.open && mark.id===place.farmId && mark.field===place.parcelId;
      farmBookmark.current={kind:picked.target.kind,id:picked.target.id,contract:picked.target.contract,field:picked.context.parcel_id,open};
      setMapPlace(place);
    }
    const dest = destination === 'spatial' ? 'operations' : destination;
    const views = { operations: 'farm-map', agronomy: 'agronomy', explorer: 'editor', workflows: 'workflow',
      agents: 'agents', knowledge: 'vault', tests: 'tests' };
    setActiveDestination(dest);
    setActiveView(views[dest]);
    setSelection(part);
    setJump(null);
    setInspectorOpen(false);
    setSidebarOpen(!compact && dest !== 'operations' && dest !== 'agronomy' && (dest !== 'workflows'||part==='equipment'));
    setOutputDrawerOpen(false);
  };

  const openLine = (line: number) => {
    handleSelectDestination('explorer');
    setIsSplitView(false);
    setJump({ line });
  };

  useEffect(() => {
    if (compact) setSidebarOpen(false);
  }, [compact]);

  useEffect(() => {
    if (overlayInspector) setInspectorOpen(false);
  }, [overlayInspector]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (isSimulating) {
      const stepMs = Math.max(50, Math.round(250 / timelineSpeed));
      timer = setInterval(() => {
        setCurrentDay(d => {
          if (d >= SEASON_DAYS) {
            setIsSimulating(false);
            return SEASON_DAYS;
          }
          return d + 1;
        });
      }, stepMs);
    }
    return () => clearInterval(timer);
  }, [isSimulating, timelineSpeed]);

  const handleCommit = () => {
    if (hasLintError) {
      setActiveView('editor');
      return;
    }
    const newRecord: CommitRecord = {
      hash: buildRecordHash({
        presetId: activePreset.id,
        day: currentDay,
        commitCount: commits.length + 1
      }),
      author: 'Linn Htet Aung',
      time: 'Just now',
      message: `Compile Decision Package: ${activePreset.crop} on main ledger (illustrative water -${activePreset.waterReduction}%)`,
      standard: activePreset.standard,
      yieldDelta: `Example +$${Math.round(organicPremiumPerHa(activePreset))}/ha premium`
    };
    setCommits(previous => [newRecord, ...previous]);
  };

  const showSplitEditor = isSplitView && activeView === 'editor' && selection !== 'boundary' && !compact;
  const isFullBleed = activeView === 'spatial' || activeView === 'ops' || activeView === 'paddy-settings' || activeView === 'fleet' || activeView === 'farm-map' || activeView === 'twin' || activeView === 'agronomy' || activeView === 'admin';
  const [selectedFarmId, setSelectedFarmId] = useState<string>(
    () => new URLSearchParams(window.location.search).get('farm') || DEMO_FARM_ID
  );
  const [mapPlace, setMapPlace] = useState<FarmPlace | null>(null);
  const farmList = useFarmList();
  const session = activeSession();
  const training = !session || session.workspace === 'training';
  const isIt = session?.workspace === 'it' && session.roles.includes('it');
  const presets = training ? ASEAN_PRESETS : [];
  const picked = field.pending ? null : field.current;
  const place = farmPlace({
    view: activeView,
    opened: selectedFarmId,
    onMap: mapPlace,
    inCase: picked && {
      kind: picked.target.kind, farmId: picked.target.id, label: picked.target.label,
      parcelId: picked.context.parcel_id, contract: picked.context.contract_hash,
    } || askedPlace(field.asked),
  });
  const feature = fieldFeature(place, picked?.target);
  const farmBookmark = React.useRef<FarmBookmark | null>(null);
  const [mapFocus, setMapFocus] = useState<{ lat: number; lon: number } | null>(null);

  const openPaddySettings = () => {
    setActiveDestination('operations');
    setSidebarOpen(false);
    setActiveView('paddy-settings');
  };

  const returnToOperations = (farmId?: string) => {
    if (farmId) setSelectedFarmId(farmId);
    setActiveDestination('operations');
    setSidebarOpen(false);
    setActiveView('ops');
  };

  const pageNames: Record<string, string> = {
    editor: my ? 'မူကြမ်း' : 'Drafts', workflow: my ? 'လုပ်ငန်းစဉ်များ' : 'Work plans',
    agents: my ? 'သတိပေးချက်များ' : 'Alerts', tests: my ? 'စစ်ဆေးချက်များ' : 'Checks',
    vault: my ? 'ဒေသနှင့် မှတ်တမ်းများ' : 'Records',
  };
  const openAdmin = () => {
    setActiveDestination('operations');
    setSidebarOpen(false);
    setActiveView('admin');
  };
  const openTests = () => handleSelectDestination('tests');
  const toggleSidebar = () => setSidebarOpen(open => !open);
  const toggleInspector = () => setInspectorOpen(open => !open);
  const editor = <CodeEditor file={activeFile} lint={report} jump={jump} onReview={openTests}
    onFixLint={handleFixLint} codeText={codeText} setCodeText={setCodeText} />;

  const farmMenu = (
    <FarmMenu
      place={place}
      farmList={farmList}
      presets={presets}
      activePreset={activePreset}
      onSelectPreset={handleSelectPreset}
      isSimulating={isSimulating}
      onRunScenario={handleToggleSimulate}
      runPending={runPending}
      confirmFarmSwitch={() => {
        if (!field.dirty.current && codeText === initialDraft.current) return true;
        if (!window.confirm(my ? 'လယ်ယာပြောင်းပြီး မူကြမ်းများ ဖျက်မလား။' : 'Switch farms and discard unsaved drafts?')) return false;
        if (field.dirty.current) field.discard();
        return true;
      }}
      onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
      onExportSnapshot={exportWorkspace}
      onExportGeoJSON={feature ? () => {
        const blob = new Blob([JSON.stringify(feature, null, 2)], { type: 'application/geo+json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${place.farmId}_${place.parcelId}.geojson`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } : undefined}
      onExportAgriScript={() => {
        const blob = new Blob([codeText], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = activeFile;
        a.click();
      }}
      isSplitView={isSplitView}
      onToggleSplit={() => setIsSplitView(!isSplitView)}
      inspectorOpen={inspectorOpen}
      onToggleInspector={toggleInspector}
      outputDrawerOpen={outputDrawerOpen}
      onToggleOutputDrawer={() => setOutputDrawerOpen(!outputDrawerOpen)}
      theme={theme}
      onToggleTheme={toggleTheme}
      onBringFarm={() => setIsGoogleEarthModalOpen(true)}
    />
  );

  return (
    <div className="flex flex-col h-screen w-screen bg-[var(--surface-sunken)] text-[var(--text-primary)] font-sans-ui overflow-hidden select-none">
      {!isFullBleed && (
        <ContextToolbar title={pageNames[activeView] ?? 'Decision ledger'} sidebar={sidebarOpen}
          inspector={inspectorOpen} toggleSidebar={pageNames[activeView] ? toggleSidebar : undefined}
          toggleInspector={toggleInspector} />
      )}
      {/* Main Workspace Body */}
      <div className="flex flex-1 overflow-hidden relative" data-workbench={!isFullBleed}>
        {/* 2. LEFT ACTIVITY BAR (Hideable with smooth sliding transition) */}
        <ActivityBar
          farmMenu={farmMenu}
          activeDestination={activeDestination}
          onSelectDestination={dest=>handleSelectDestination(dest)}
          errorCount={report.errors}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={toggleSidebar}
          activityBarOpen={activityBarOpen}
          onToggleActivityBar={() => setActivityBarOpen(false)}
          onOpenHelp={() => setIsTourOpen(true)}
          onOpenSettings={openPaddySettings}
          settingsActive={activeView === 'paddy-settings'}
          onOpenAdmin={openAdmin}
          adminActive={activeView === 'admin'}
        />

        {/* Floating expand trigger when Activity Bar Rail is collapsed */}
        {!activityBarOpen && (
          <button
            type="button"
            onClick={() => setActivityBarOpen(true)}
            className="absolute left-0 top-1/2 -translate-y-1/2 z-40 px-1 py-3 rounded-r-md bg-[var(--surface-raised)] border border-l-0 border-[var(--border-default)] shadow-lg text-[var(--text-tertiary)] hover:text-[var(--accent)] hover:bg-[var(--surface-hover)] transition-colors duration-200"
            title="Expand Activity Bar Rail (⌘⌥B)"
            aria-label="Expand Activity Bar Rail"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}

        {pageNames[activeView] && sidebarOpen && (
          <WorkPanel side="left" overlay={compact} onClose={() => setSidebarOpen(false)}>
            <Sidebar
              destination={activeDestination}
              selection={selection}
              file={activeFile}
              report={report}
              onClose={() => setSidebarOpen(false)}
              onSelect={value => {
                if (value === 'tests') return openTests();
                setSelection(value);
                setJump(null);
                if (compact) setSidebarOpen(false);
              }}
              mcpValveOpen={mcpValveOpen}
              onToggleValve={() => setMcpValveOpen(!mcpValveOpen)}
              sluiceGateHeight={sluiceGateHeight}
              onChangeSluiceGate={setSluiceGateHeight}
              droneSimulated={droneSimulated}
              onDispatchDrone={() => setDroneSimulated(!droneSimulated)}
              windSpeedMs={windSpeedMs}
            />
          </WorkPanel>
        )}

        {/* 4. MAIN WORKBENCH (Dominant visual surface, >= 60% of workspace) */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 flex overflow-hidden">
            {showSplitEditor && (
              <div className="split-pane w-1/2 border-r border-[var(--border-default)] flex flex-col h-full">
                {editor}
              </div>
            )}

            <div className="flex-1 min-w-0 min-h-0 flex flex-col h-full">
              <ScenarioDesk view={activeView} selection={selection} field={field} go={handleSelectDestination}/>
              <ChunkBoundary key={activeView} fallback={<ViewFailed list={farmList} onOpenFarm={activeView === 'ops' ? undefined : returnToOperations} />}>
              <Suspense fallback={<p className="p-4" role="status">{my ? 'ဖွင့်နေပါသည်…' : 'Opening this view…'}</p>}>
              {activeView === 'editor' && selection === 'boundary'  && (
                <section className="wb-page"><div className="wb-content">
                  <small>Editor preset · Read only</small>
                  {field.current && !field.pending && <p>Selected field · {field.current.context.parcel_id} · {field.current.context.contract_hash?.slice(0,12) || 'Example'} · Reviewed exclusions and usable area unknown. The editor preset is independent.</p>}
                  <h1>{importedParcel.name}</h1>
                  <p>The parcel reference is separate from the editable scenario.</p>
                  <button className="wb-button" onClick={() => setSelection('')}>Back to source</button>
                  <pre>{JSON.stringify(importedParcel, null, 2)}</pre>
                </div></section>
              )}
              {activeView === 'editor' && !showSplitEditor && selection !== 'boundary' && editor}
              {activeView === 'tests' && selection!=='replay' && (
                <section className="wb-page"><div className="wb-content">
                  <small>{activeFile}</small>
                  <h1>{my ? 'မူကြမ်းစစ်ဆေးချက်များ' : 'Scenario checks'}</h1>
                  <p>{my ? 'စိုက်ခင်း API ဖြင့် မူကြမ်းကိုသာ စစ်ဆေးသည်။ စက်ပစ္စည်းနှင့် မော်ဒယ်ကို မစစ်ဆေးပါ။' : 'Checks the editor draft with the farm API. No hardware tests or benchmarks run here.'}</p>
                  <button className="wb-button" onClick={()=>handleSelectDestination('explorer')}>{my ? 'မူကြမ်းသို့' : 'Back to draft'}</button>
                  {selection && <button className="wb-button" onClick={() => setSelection('')}>{my ? 'အားလုံးပြရန်' : 'Show all findings'}</button>}
                  <ScenarioChecks report={report} filter={selection} onLine={openLine} />
                  {!field.pending && (field.current?.context.mode==='example' || field.current?.seed) && <details className="fv-models" key={scenarioId}>
                    <summary>Model evidence · {field.current.context.parcel_id}</summary>
                    <details>
                      <summary>Field validation unavailable</summary>
                      <p>This example has no paired field observations. Simulated decisions do not count as validation.</p>
                      <button className="wb-button" onClick={()=>handleSelectDestination('knowledge')}>View historical regional evaluation</button>
                    </details>
                  </details>}
                  {field.current?.context.mode==='authorized' && !field.current.seed && !field.pending && <ModelResults key={field.current.context.scenario_id} farmId={field.current.target.id} />}
                </div></section>
              )}

              {activeView === 'ops' && (
                <FarmOpsView
                  farmId={selectedFarmId}
                  onBack={(at) => {
                    farmBookmark.current = null;
                    void field.select(null);
                    setMapFocus(at ?? null);
                    setActiveDestination('operations');
                    setActiveView('farm-map');
                  }}
                />
              )}
              {activeView === 'agronomy' && selection==='tools' && <AgronomyView />}
              {activeView === 'admin' && <section className="wb-page"><AdminPanel onBack={() => setActiveView('farm-map')} /></section>}
              {activeView === 'paddy-settings' && <PaddySettingsView onBack={() => returnToOperations()} />}
              {(showSplitEditor || ['farm-map','spatial','presets'].includes(activeView)) && (
                <Suspense fallback={<div className="aq-root aq-farmmap-loading" role="status">Loading the farm map</div>}>
                  <FarmMapView
                    bookmark={farmBookmark}
                    focus={mapFocus}
                    onPlace={setMapPlace}
                    onOpenFleet={() => setActiveView('fleet')}
                    onOpenOps={returnToOperations}
                    notice={isIt ? (
                      <ChunkBoundary fallback={null}>
                        <Suspense fallback={null}>
                          <AttentionStrip onOpen={openAdmin} />
                        </Suspense>
                      </ChunkBoundary>
                    ) : null}
                  />
                </Suspense>
              )}
              {activeView === 'fleet' && (
                <FleetMonitorView
                  onOpenFarmMap={() => setActiveView('farm-map')}
                  onOpenOps={(farmId) => returnToOperations(farmId)}
                  onOpenSettings={openPaddySettings}
                  onOpenTwin={() => setActiveView('twin')}
                />
              )}
              {activeView === 'twin' && (
                <Suspense fallback={<div className="aq-root aq-farmmap-loading" role="status">Loading practice plans</div>}>
                  <TwinWorkspace onBack={() => setActiveView('fleet')} />
                </Suspense>
              )}

              {activeView === 'workflow' && ['calendar','equipment'].includes(selection) && (
                <WorkflowDAG key={scenarioId}
                  fieldLabel={field.pending ? undefined : field.current?.context.parcel_id}
                  activePreset={activePreset}
                  reference={importedParcel.name}
                  gate={sluiceGateHeight} valve={mcpValveOpen} drone={droneSimulated} wind={windSpeedMs}
                  calendar={selection === 'calendar'} onToggleControls={toggleSidebar}
                  currentDay={currentDay}
                  onSelectDay={setCurrentDay}
                />
              )}

              {activeView === 'vault' && !!selection && selection!=='lots' && (
                <BrainVault activePreset={activePreset} selection={selection} onReview={openTests} />
              )}

              {activeView === 'ledger' && (
                <GitLedger commits={commits} />
              )}

              {(activeView === 'agents' || activeView === 'mcp') && selection!=='monitor' && !!selection && !field.pending && field.current?.context.mode==='authorized' && (
                <AgentStudio key={field.current.context.scenario_id} farmId={field.current.target.id} script={codeText} selection={selection} />
              )}
              </Suspense>
              </ChunkBoundary>
            </div>
          </div>

          {((activeView === 'workflow' && ['equipment','calendar'].includes(selection)) || (activeView === 'editor' && selection !== 'boundary')) && (
            <SimulationTimeline
              currentDay={currentDay}
              onSelectDay={setCurrentDay}
              isSimulating={isSimulating}
              onToggleSimulate={handleToggleSimulate}
              speed={timelineSpeed}
              onChangeSpeed={setTimelineSpeed}
              onRestart={handleStopReplay}
              breakpoints={[35, 68, 92]}
            />
          )}
        </main>

        {!isFullBleed && inspectorOpen && (
          <WorkPanel side="right" overlay={overlayInspector || showSplitEditor} onClose={() => setInspectorOpen(false)}>
            <ContextInspector
              parcel={importedParcel}
              activePreset={activePreset}
              currentDay={currentDay}
              report={report}
              onClose={() => setInspectorOpen(false)}
              onOpenPerformance={openTests}
            />
          </WorkPanel>
        )}
      </div>

      {runBlockReason ? (
        <RunLocked
          reason={runBlockReason}
          onUpgrade={() => notifyParent('aq:limit-reached')}
          onClose={() => setRunBlock(null)}
        />
      ) : null}

      {/* 8. BOTTOM OUTPUT DRAWER (Tabs: Problems, Tests, Logs, Receipts, Terminal) */}
      {outputDrawerOpen && (
        <OutputDrawer
          onClose={() => setOutputDrawerOpen(false)}
          activeTab={outputDrawerTab}
          onSelectTab={setOutputDrawerTab}
          report={report}
          latest={dataFreshness}
          onLine={openLine}
          onTests={openTests}
        />
      )}

      {/* 9. STATUS BAR */}
      <StatusBar
        mode={activeView==='farm-map'||field.pending?undefined:field.current?.seed?'example':field.current?.context.mode}
        lastCheck={activeView==='farm-map'||field.pending?undefined:field.current?.checked}
        scenarioLabel={activePreset.standard}
        report={report}
        drawerOpen={outputDrawerOpen && outputDrawerTab === 'problems'}
        onOpenOutputDrawer={() => {
          setOutputDrawerOpen(!outputDrawerOpen || outputDrawerTab !== 'problems');
          setOutputDrawerTab('problems');
        }}
      />

      {/* Cmd+K Command Palette Modal */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        presets={presets}
        onSelectPreset={handleSelectPreset}
        onSimulate={handleToggleSimulate}
        onFetchSatellite={handleFetchSatellite}
        onFixLint={handleFixLint}
        onSetActiveView={(view: string) => {
          const destinations: Record<string, ActivityDestination> = {
            editor: 'explorer', workflow: 'workflows', vault: 'knowledge', agents: 'agents',
            tests: 'tests', agronomy: 'agronomy', 'farm-map': 'operations',
          };
          if (destinations[view]) return handleSelectDestination(destinations[view]);
          setActiveView(view);
          setActiveDestination('operations');
          setSidebarOpen(false);
          setInspectorOpen(false);
        }}
        onOpenTerminal={() => {
          setOutputDrawerOpen(true);
          setOutputDrawerTab('terminal');
        }}
        onToggleSplit={() => setIsSplitView(!isSplitView)}
        isSplitView={isSplitView}
      />

      {/* Guided Tour Modal */}
      <IntuitiveTourModal
        isOpen={isTourOpen}
        onClose={() => setIsTourOpen(false)}
        onQuickDemo={() => {
          setIsSimulating(true);
          handleFixLint();
        }}
      />

      {/* Google Earth GIS Land Importer Modal */}
      <GoogleEarthImportModal
        isOpen={isGoogleEarthModalOpen}
        onClose={() => setIsGoogleEarthModalOpen(false)}
        onSelectParcel={handleSelectEarthParcel}
        currentParcelId={importedParcel?.id}
      />
    </div>
  );
};

function generateAgriCodeForEarth(parcel: GoogleEarthLandParcel, hasError: boolean): string {
  const fert = hasError ? 'synthetic_urea' : 'AzollaBioCompost';
  const lat = parcel.centroid.lat.toFixed(4);
  const lon = parcel.centroid.lon.toFixed(4);
  return `// Farm Simulation agronomic contract (.agri)
// Imported from Google Earth: ${parcel.region} (${parcel.country}), centroid [${lat}, ${lon}]
// The verifier checks units, ranges and safety invariants; thresholds marked TO VERIFY need a local source.

farm ${parcel.id}_farm {
    name: "${parcel.country} imported parcel"
    location: [${lat}, ${lon}]
    standard: ASEAN_ORGANIC_ASOA

${contractTerms()}
}

parcel ${parcel.id} {
    area: ${parcel.areaHectares} ha
    soil: soilgrids_profile("${parcel.soilSeries}")
    hydrology {
        regime: AWD_SAFE
        trigger_irrig_below: -15 cm
        flowering_lock_depth: 3 cm .. 5 cm
        percolation: 3 mm/day
    }
    fertigation {
        source: "${fert}"
        max_nitrogen_rate: 65.0 kg_N/ha
    }
    sensors { water_depth: "${parcel.id}-tube" }
}
`;
}

function contractTerms(): string {
  return `    actuation_gates {
        max_wind_speed: 5.5 m/s
        valid_delta_t: 2.0 C .. 8.0 C
        max_rain_6h_post: 10.0 mm
    }

    yield_logic {
        max_canopy_nitrogen: 85 kg/ha
        min_marginal_roi: 1.5x
    }

    schedule {
        crew: 2
        irrigate: 3 h
        spray: 2 h
        scout: 1 h
    }`;
}

function generateAgriCode(preset: AseanPreset, hasError: boolean): string {
  const fert = hasError ? 'synthetic_urea' : 'AzollaBioCompost';
  return `// Farm Simulation agronomic contract (.agri), written once by the buyer's agronomist
// Region: ${preset.country}, ${preset.region}. Standard: ${preset.standard}
// The scheduler computes the daily plan from these terms; field use needs local sources for TO VERIFY values.

farm ${preset.id}_coop {
    name: "${preset.country} contract cooperative"
    location: [${preset.lat}, ${preset.lon}]
    standard: "${preset.standard}"

${contractTerms()}
}

parcel ${preset.id}_field_01 {
    area: 12.5 ha
    crop: "${preset.variety}"
    soil: soilgrids_profile("depth:0-60cm")
    hydrology {
        regime: AWD_SAFE
        trigger_irrig_below: -15 cm
        flowering_lock_depth: 3 cm .. 5 cm
        percolation: 3 mm/day
    }
    fertigation {
        source: "${fert}"
        max_nitrogen_rate: 65.0 kg_N/ha
    }
    sensors { water_depth: "${preset.id}-field-01-tube" }
}
`;
}
