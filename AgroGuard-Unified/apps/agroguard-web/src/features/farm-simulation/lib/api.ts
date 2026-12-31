/**
 * Typed client for the AgriQill FastAPI backend.
 *
 * Base URL comes from VITE_API_BASE (default same-origin, which the Vite dev
 * proxy forwards to the local backend). Every function validates the response
 * shape and throws a plain Error with the server's detail on a non-2xx.
 */

import type { RiverStation } from './farmmap/riverWatch.ts';
import type { ActuationVerdict, BoundaryState, CropCatalog, FarmCheck, LivePlan, OpsPlan, Proposal } from '../data/ops/types';
import { ApiError, BusyError } from './apiError.ts';
import type { ContractSpec } from './contractFarm.ts';
import { parseRetryAfter } from './http.ts';
import { planToken } from './quota.ts';
import type { DailyWeather } from './signinField.ts';

const BASE = (import.meta.env?.VITE_API_BASE ?? '').replace(/\/$/, '');
let assignment: string | undefined;

export function setAssignment(account?:string|null, revision?:number) {
  assignment = account && revision ? account + '@' + revision : undefined;
}

const ACCESS_CODE_KEY = 'agriquill.accessCode';

export function accessCode(): string {
  try {
    return localStorage.getItem(ACCESS_CODE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setAccessCode(code: string): void {
  try {
    if (code) localStorage.setItem(ACCESS_CODE_KEY, code);
    else localStorage.removeItem(ACCESS_CODE_KEY);
  } catch {
    return;
  }
}

const PRODUCER_TOKEN_KEY = 'agriquill.producerToken';

export function producerToken(): string {
  try {
    return localStorage.getItem(PRODUCER_TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setProducerToken(token: string): void {
  try {
    localStorage.setItem(PRODUCER_TOKEN_KEY, token);
  } catch {
    return;
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return (await send(path, init)).json() as Promise<T>;
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  const code = accessCode();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(code ? { 'x-agriquill-write-token': code } : {}),
      ...(planToken() ? { authorization: `Bearer ${planToken()}` } : {}),
      ...(producerToken() ? { 'x-agriquill-producer-token': producerToken() } : {}),
      ...(assignment && !path.endsWith('/auth/me') ? {'x-agriquill-assignment':assignment}:{}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    let code: string | null = null;
    let explained = false;
    try {
      const body = await res.json();
      const raw = body.detail ?? body;
      explained = typeof body.detail === 'string';
      detail = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map((e) => e?.msg ?? '').filter(Boolean).join('. ') || detail : JSON.stringify(raw);
      code = typeof body.code === 'string' ? body.code : typeof raw?.code === 'string' ? raw.code : null;
    } catch {
      /* ignore */
    }
    const requestId = res.headers.get('x-request-id');
    const retryAfter = parseRetryAfter(res.headers.get('retry-after'));
    // A 503 that names its cause and gives no Retry-After is a server fault the user must read, not load.
    const busy = res.status === 429 || (res.status === 503 && (retryAfter !== undefined || !explained));
    if (busy) throw new BusyError(res.status, retryAfter ?? null, code, requestId);
    throw new ApiError(detail, res.status, code, requestId);
  }
  return res;
}

export async function backendHealthy(): Promise<boolean> {
  try {
    const body = await request<{ status: string }>('/api/v1/agriquill/health', { signal: AbortSignal.timeout(8000) });
    return body.status === 'ok';
  } catch {
    return false;
  }
}

export interface AuthMe {
  buyer_kind?: string | null;
  assignment_revision?:number;
  account?: string | null;
  workspace?: 'it' | 'training' | 'farmer' | 'buyer' | 'seller' | 'unassigned';
  name: string | null;
  roles: string[];
  sign_in_required: boolean;
  farms?: string[] | null;
}

export async function getAuthMe(code?: string, signal?: AbortSignal): Promise<AuthMe> {
  const deadline = AbortSignal.timeout(12000);
  return request<AuthMe>(
    '/api/v1/agriquill/auth/me',
    { signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      ...(code === undefined ? {} : { headers: { 'x-agriquill-write-token': code } }) }
  );
}

export async function getTerritoryProfile(lat: number, lon: number) {
  return request<{
    location: { latitude: number; longitude: number; country_code: string };
    soil_profile: { provider: string; layers: unknown[] };
    weather_forecast: { provider: string; forecast_days: number; daily?: DailyWeather[] };
    latency_ms: number;
  }>(`/api/v1/agriquill/territory-profile?lat=${lat}&lon=${lon}`);
}

export async function runSim(parcelId: string, days = 120, signal?: AbortSignal) {
  return request<{ task_id: string; status: string; check_status_url: string }>(
    '/api/v1/agriquill/sim/run',
    { method: 'POST', signal, body: JSON.stringify({ parcel_id: parcelId, simulation_days: days }) }
  );
}

export async function getSimStatus(taskId: string) {
  return request<{ task_id: string; status: string; result?: unknown; elapsed_ms?: number }>(
    `/api/v1/agriquill/sim/status/${taskId}`
  );
}

export async function validateEvidence(evidence: Record<string, unknown>) {
  return request<{ valid: boolean; quality_flag: string; errors: string[] }>(
    '/api/v1/agriquill/evidence/validate',
    { method: 'POST', body: JSON.stringify({ evidence }) }
  );
}

export async function getEvidencePassport(items: Record<string, unknown>[]) {
  return request<{ known: number; stale: number; conflicted: number; missing: number; total: number }>(
    '/api/v1/agriquill/evidence/passport',
    { method: 'POST', body: JSON.stringify({ items }) }
  );
}

export async function getEto(input: {
  tmax_c: number; tmin_c: number; rh_mean_pct: number;
  wind2_ms: number; solar_mj_m2_day: number; kc?: number;
}) {
  return request<{ et0_mm_day: number; etc_mm_day?: number; equation: string }>(
    '/api/v1/agriquill/agronomy/eto',
    { method: 'POST', body: JSON.stringify(input) }
  );
}

export interface OpsPlanRequest {
  farm_id: string;
  country: string;
  standard: string | null;
  start_date: string;
  paddies: {
    id: string;
    crop_id: string;
    stage: string;
    days_since_planting: number | null;
    area_ha: number | null;
    water_depth_cm: number[];
    ndvi: number[];
  }[];
  weather_history: { rain_mm: number; temp_c: number; rh_pct: number; wind_ms: number }[];
  weather_forecast: { rain_mm: number; temp_c: number; rh_pct: number; wind_ms: number }[];
  assets: { id: string; kind: string; label: string; status: string; serves: string[] }[];
  threshold_overrides?: Record<string, number>;
  lat?: number;
  lon?: number;
}

export async function planOperations(body: OpsPlanRequest, signal?: AbortSignal) {
  return request<OpsPlan>('/api/v1/agriquill/ops/plan', {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  });
}

export interface AgentDecisionRequest {
  proposal_id: string;
  agent: string;
  farm_id: string;
  paddy_ids: string[];
  title: string;
  action: string | null;
  decision: 'approved' | 'rejected';
  decided_by: string;
  task_ids: string[];
  evidence: { label: string; value: string; source: string }[];
}

export async function recordAgentDecision(body: AgentDecisionRequest) {
  return request<{ recorded: boolean; ledger_commit_hash: string }>('/api/v1/agriquill/agents/decisions', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function getCropCatalog(country?: string) {
  const query = country ? `?country=${encodeURIComponent(country)}` : '';
  return request<CropCatalog>(`/api/v1/agriquill/ops/crops${query}`);
}

export interface ActuationRequest {
  target: 'irrigation_valve' | 'sluice_gate' | 'drone';
  parcel_standard: string;
  declared_inputs: string[];
  wind_speed_ms?: number;
  requested_minutes?: number;
  operator_confirmed: boolean;
  approval_pin?: string;
  challenge_token?: string;
  farm_id?: string;
  task_title?: string;
  paddy_id?: string | null;
}

export async function evaluateActuation(body: ActuationRequest) {
  return request<ActuationVerdict>('/api/v1/agriquill/actuation/approve', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function getLedger() {
  return request<{ valid: boolean; head: string | null; entries: unknown[] }>(
    '/api/v1/agriquill/ledger'
  );
}

export interface LintDiagnostic {
  code: string;
  severity: 'ERROR' | 'WARNING';
  line: number;
  column: number;
  message: string;
  recommendation: string;
}

export async function lintAgri(scriptContent: string, signal?: AbortSignal) {
  return request<{ is_valid: boolean; diagnostics: LintDiagnostic[] }>('/api/v1/agriquill/dsl/lint', {
    method: 'POST',
    body: JSON.stringify({ script_content: scriptContent }),
    signal,
  });
}

export async function getContract(farmId: string, signal?: AbortSignal) {
  return request<{ farm_id: string; is_valid: boolean; contract: ContractSpec | null; sha256: string; boundaries?: Record<string, BoundaryState> }>(
    `/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}`, { signal }
  );
}

export async function reviewBoundary(farmId: string, parcelId: string, sha256: string, reviewer: string) {
  return request<BoundaryState>(
    `/api/v1/agriquill/farms/${encodeURIComponent(farmId)}/parcels/${encodeURIComponent(parcelId)}/boundary-review`,
    { method: 'POST', body: JSON.stringify({ boundary_sha256: sha256, reviewed_by: reviewer }) }
  );
}

export interface ContractListing {
  farm_id: string;
  name: string | null;
  location: [number, number] | null;
  parcels: number;
  area_ha: number | null;
  herds: number;
  valid: boolean;
  seed: boolean;
  scenario_access?: boolean;
}

export async function listContracts(signal?: AbortSignal) {
  return request<{ contracts: ContractListing[] }>('/api/v1/agriquill/contracts', { signal });
}

export type AssetKind = 'pump' | 'drone' | 'sluice' | 'gate';

export interface OnboardAsset {
  id: string;
  kind: AssetKind;
  label: string;
  serves: string[];
}

export interface OnboardRequest {
  name: string;
  country: string;
  registered_by: string;
  utc_offset?: string;
  standard?: string;
  boundaries?: { filename: string; text?: string; base64?: string };
  fields_csv?: string;
  readings_csv?: string;
  inputs_csv?: string;
  assets?: OnboardAsset[];
}

export interface OnboardDiagnostic {
  code: string;
  severity: string;
  message: string;
  line?: number;
}

export interface ImportResult {
  stored: number;
  duplicate: number;
  assumed_time: number;
  rejected: { line: number; reason: string }[];
}

export interface OnboardResult {
  farm_id: string;
  verdict: { is_valid: boolean; diagnostics: OnboardDiagnostic[] };
  to_verify: number;
  notes: string[];
  readings: ImportResult | null;
  inputs: ImportResult | null;
}

export async function onboardFarm(farmId: string, body: OnboardRequest) {
  return request<OnboardResult>(`/api/v1/agriquill/farms/${encodeURIComponent(farmId)}/onboard`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export interface FieldsAdded {
  farm_id: string;
  added: string[];
}

export async function addFarmFields(farmId: string, boundaries: NonNullable<OnboardRequest['boundaries']>, registeredBy: string) {
  return request<FieldsAdded>(`/api/v1/agriquill/farms/${encodeURIComponent(farmId)}/parcels`, {
    method: 'POST',
    body: JSON.stringify({ boundaries, registered_by: registeredBy }),
  });
}

export async function planLive(farmId: string, signal?: AbortSignal) {
  return request<LivePlan>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/plan`, {
    method: 'POST',
    signal,
  });
}

export async function runWatch(farmId: string) {
  return request<{ farm_id: string; proposals: Proposal[]; status: string }>(
    `/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/watch`,
    { method: 'POST' }
  );
}

export async function getProposals(farmId: string) {
  return request<{ proposals: Proposal[] }>(
    `/api/v1/agriquill/proposals?farm_id=${encodeURIComponent(farmId)}`,
    { cache: 'no-store' }
  );
}

export async function decideProposal(proposalId: string, decision: 'approved' | 'rejected', decidedBy: string) {
  return request<Proposal>(`/api/v1/agriquill/proposals/${encodeURIComponent(proposalId)}/decision`, {
    method: 'POST',
    body: JSON.stringify({ decision, decided_by: decidedBy }),
  });
}

export interface ReadingRequest {
  submission_id?: string;
  photo_pending?: boolean;
  device_id: string;
  observed_at: string;
  values: Record<string, number>;
  reporter: string;
  photo_base64?: string;
}

export interface FarmSummary {
  farm_id: string;
  name: string | null;
  contract: { valid: boolean; sha256: string; standard: string | null; parcels: number; area_ha: number | null; to_verify: number };
  monitoring: { sensor_ok: number; scout_72h: number; model: number; unknown: number; paddies: number } | null;
  weather: { provider: string; sha256: string; retrieved_at: string } | null;
  work: { tasks: number; scheduled: number; blocked: { title: string; reason: string }[] };
  proposals: { open: number; approved: number; rejected: number };
  decisions?: { rehearsed: number; scored: number; inside_band: number; mean_abs_error_cm: number | null; status: string };
  ledger: { valid: boolean; entries: number; head: string };
  missing: { field: string; reason: string }[];
}

export interface HerdRequest {
  id: string;
  kind: string;
  species?: string;
  count: number;
  paddy?: string;
  min_water_cm?: number;
  min_oxygen_mg_l?: number;
  added_by: string;
}

export async function addHerd(farmId: string, body: HerdRequest) {
  return request<{ is_valid: boolean }>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/herds`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export interface MonitoringFlag {
  observed_at: string;
  reading_cm: number;
  predicted_cm: number;
  kind: string;
  meaning: string;
  status?: 'unconfirmed' | 'confirmed' | 'conflicting';
}

export interface MonitoringPaddy {
  sensor?: {device_id:string; status:string; issues:string[]} | null;
  id: string;
  scout: { value_cm: number; observed_at: string; reporter: string; age_h: number } | null;
  model: {
    depth_cm: number;
    sigma_cm: number;
    source: 'MEASURED' | 'DERIVED' | null;
    flags: MonitoringFlag[];
    series: number[];
    series_dates: string[];
    band: { p10: number[]; p50: number[]; p90: number[] } | null;
    band_dates: string[];
    shadow?: { status: 'shadow' | 'promote'; pairs: number; mae_cm?: { one_state: number | null; augmented: number | null }; reason?: string } | null;
  } | null;
  missing: { field: string; reason: string }[];
}

export interface FarmMonitoring {
  farm_id: string;
  status: string;
  generated_at?: string;
  coverage?: { sensor_ok: number; scout_72h: number; model: number; unknown: number; paddies: number };
  paddies?: MonitoringPaddy[];
  missing?: { field: string; reason: string }[];
}

export interface SatelliteScene {
  scene_id: string;
  datetime: string;
  status: 'clear' | 'cloudy' | 'outside' | 'unavailable';
  ndvi: number | null;
  ndwi: number | null;
  clear_fraction?: number | null;
  scene_cloud_pct?: number | null;
  reason: string | null;
}

export interface FarmSatellite {
  farm_id: string;
  window_days: number;
  parcels: { id: string; series: SatelliteScene[]; missing: { field: string; reason: string }[]; provider?: string }[];
}

export async function getSatellite(farmId: string, days = 60) {
  return request<FarmSatellite>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/satellite?days=${days}`);
}

export interface RadarScene {
  scene_id: string;
  datetime: string;
  relative_orbit: number | null;
  vv_db: number | null;
  call: 'open water' | 'no open water' | null;
  reason?: string | null;
}

export interface FarmRadar {
  farm_id: string;
  shadow: true;
  parcels: {
    id: string;
    series: RadarScene[];
    missing: { field: string; reason: string }[];
    revisit?: { same_orbit_days: number | null; shortest_resolvable_cycle_days: number | null; reason: string | null };
    agreement?: { pairs: number; agree: number | null; chance: number | null; reason: string | null };
  }[];
}

export type FloodLevel = 'low' | 'watch' | 'high' | 'unknown';

export interface RiverCell {
  lat: number;
  lon: number;
  km: number;
  mean_flow: number | null;
  years: number;
  levels?: { watch: number; high: number; q5: number };
  high_years: number[];
  forecast?: { watch: { chance: number | null; first_date: string | null }; high: { chance: number | null; first_date: string | null } };
  level: FloodLevel;
  reason?: string;
}

export interface RiverDay {
  date: string;
  likely: number;
  could: number;
}

export interface FarmRisk {
  farm_id: string;
  level: FloodLevel;
  provider?: string;
  flood_date?: string | null;
  elevation?: { mean_m: number | null; min_m: number | null; max_m: number | null; within_dem_error: boolean | null; accuracy?: string };
  /** Forecast flow by day, as a percentage of the flood line. */
  river?: { watch_pct: number; days: RiverDay[] };
  nearest?: RiverCell;
  main?: RiverCell;
  parcels?: { id: string; advice: { action: 'none' | 'protect' | 'harvest_early'; text: string }; planting: { text: string } | null }[];
  assumptions?: Record<string, string>;
  missing: { field: string; reason: string }[];
  ready?: FloodReady | null;
}

/** What the farmer has ticked. An empty list means the warning was opened. */
export interface FloodReady {
  done: string[];
  by: string;
  at: string;
}

export interface FloodBoard {
  farms: (Pick<FarmRisk, 'farm_id' | 'level' | 'flood_date' | 'parcels' | 'missing'> & { ready: FloodReady | null })[];
  unknown: string[];
}

export const saveFloodReady = (farmId: string, done: string[]) =>
  request<FloodReady>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/flood-ready`, { method: 'PUT', body: JSON.stringify({ done }) });

export async function getRisk(farmId: string, signal?: AbortSignal) {
  return request<FarmRisk>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/risk`, { signal });
}

export interface HarvestParcel {
  parcel: string;
  crop: string | null;
  tonnes: [number, number] | null;
  area_ha?: number;
  reason?: string;
  yield?: {
    t_ha: number | null;
    t_ha_5y?: [number, number];
    year?: number;
    item?: string;
    flag_meaning?: string;
    backtest?: { within_10: number; n: number; mape_pct: number; years: string; rule: string } | null;
  };
}

export interface HarvestReference {
  farm_id: string;
  country: string | null;
  country_name: string | null;
  parcels: HarvestParcel[];
  note: string;
}

export async function getHarvestReference(farmId: string) {
  return request<HarvestReference>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/harvest-reference`);
}

export type SeasonKey = 'rainy' | 'hot_dry' | 'cool_dry';

export interface SeasonRun {
  season: SeasonKey;
  from: number;
  to: number;
}

export interface FarmSeasons {
  farm_id: string;
  months: { month: number; rain_mm: number; t_c: number; season: SeasonKey; label: string }[] | null;
  runs: SeasonRun[];
  wet_all_year?: boolean;
  wettest_months?: number[];
  now: { season: SeasonKey; label: string; until_month: number; next: SeasonRun | null } | null;
  month: number;
  rule: string;
  reason?: string;
  period?: string | null;
  note?: string | null;
  source?: { provider: string; url: string; retrieved_at: string; sha256: string } | null;
}

export async function getSeasons(farmId: string) {
  return request<FarmSeasons>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/seasons`);
}

export interface WaterTotals {
  rain_mm: number;
  transpiration_mm: number;
  evaporation_mm: number;
  percolation_mm: number | null;
}

export interface ParcelFlows {
  id: string;
  stage: string | null;
  water: {
    total: WaterTotals;
    net_mm: number | null;
    unknown: { field: string; reason: string }[];
    method: string;
    days: { date: string; evaporation_bound: string }[];
  };
  methane: {
    kg_ha: number | null;
    range_kg_ha?: [number, number];
    farm_kg?: number | null;
    continuous_flooding_kg_ha?: number;
    saved_vs_flooding_kg_ha?: number;
    regime?: string;
    season_days?: number;
    season_basis?: string;
    assumed?: string[];
    reason?: string;
    source: string;
  };
  nitrogen?: {
    applied_kg_n_ha: number;
    volatilised_kg_n_ha: number;
    leached_kg_n_ha: number;
    n2o_direct_kg_n_ha: number;
    n2o_indirect_kg_n_ha: number;
    remaining_kg_n_ha: number;
    not_counted: number;
    not_counted_reason: string | null;
    source: string;
  };
  climate?: {
    co2e_kg_ha: number | null;
    range_kg_ha?: [number, number];
    left_out?: string[];
    reason?: string;
    source: string;
  };
}

export interface FarmFlows {
  farm_id: string;
  status: string;
  days?: { date: string; et0_mm: number; canopy: { vpd_kpa_mean: number | null; vpd_kpa_max: number | null; wet_hours: number; wet_rule: string } }[];
  parcels?: ParcelFlows[];
  sources?: { water: string; methane: string; weather: string };
  missing?: { field: string; reason: string }[];
}

export async function getFlows(farmId: string) {
  return request<FarmFlows>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/flows`);
}

export type JobKind ='irrigate' | 'drain' | 'scout' | 'spray' | 'harvest';

export interface PersonaVariation {
  label?: string;
  persona: 'manual' | 'tech';
  crew: number;
  machines?: string[] | null;
  budget?: number | null;
  unit_prices?: Partial<Record<JobKind, number>>;
  inflation_pct?: number;
  durations_h?: Partial<Record<JobKind, number>>;
}

export interface PersonaTask {
  id: string;
  title: string;
  date: string;
  paddy_id: string | null;
  asset_id: string | null;
  manual_kind?: JobKind;
  blocked_reason: string | null;
  cost?: number | null;
  schedule: { status: string; kind?: JobKind; start?: string; duration_h?: number };
}

export interface PersonaPlanResult {
  label: string;
  persona: 'manual' | 'tech';
  crew: number;
  machines: string[];
  own_hours: JobKind[];
  outcome: {
    scheduled: number;
    blocked: { id: string; title: string; reason: string | null }[];
    lateness_h: number;
    by_hand: number;
    solver: string | null;
    cost: {
      priced_total: number;
      unpriced_jobs: number;
      budget: number | null;
      inflation_pct: number;
      within_budget: boolean | null;
      dropped: { id: string; title: string; cost: number; days: number }[];
      note: string | null;
    };
  };
  tasks: PersonaTask[];
}

export interface PersonaPlans {
  farm_id: string;
  status: string;
  plans?: PersonaPlanResult[];
  missing?: { field: string; reason: string }[];
  shared_forecast?: { generated_at: string; weather_source: string };
  approval?: string;
}

export async function getPersonaPlans(farmId: string, variations: PersonaVariation[]) {
  return request<PersonaPlans>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/persona-plan`, {
    method: 'POST',
    body: JSON.stringify({ variations }),
  });
}

export async function getRadar(farmId: string, days = 60) {
  return request<FarmRadar>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/radar?days=${days}`);
}

export async function getDeviceReading(device: string, metric: string, signal: AbortSignal) {
  const query = new URLSearchParams({device_id:device, metric});
  return request<{reading: import('./farmview/fieldLab.ts').Reading & {unit: string} | null}>(`/api/v1/agriquill/telemetry/latest?${query}`, { signal });
}

export async function getMonitoring(farmId: string, signal?: AbortSignal) {
  return request<FarmMonitoring>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/monitoring`, { signal });
}

export async function getSummary(farmId: string) {
  return request<FarmSummary>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/summary`);
}

export async function getFarmCheck(farmId: string) {
  return request<FarmCheck>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/check`);
}

export async function putPhotoChunk(submission:string,device:string,bytes:Uint8Array<ArrayBuffer>,digest:string,offset:number){
  return request<{next_offset?:number; submission_id:string; assignment_revision:number; device_id:string;
    evidence?:string; photo_pending:boolean}>('/api/v1/agriquill/telemetry/readings/photo',{
    method:'PUT',
    signal:AbortSignal.timeout(90000),
    headers:{
      'content-type':'application/octet-stream',
      'X-Submission':submission,'X-Device':device,'X-Digest':digest,
      'X-Photo-Size':String(bytes.length),'X-Photo-Offset':String(offset),
    },
    body:bytes.slice(offset,offset+256*1024)
  });
}

export async function postReading(body: ReadingRequest, photo = false) {
  return request<{ assignment_revision?:number; submission_id?: string; device_id: string; photo_pending?: boolean; evidence?: string; stored: {metric: string; value: number}[]; rejected: { field: string; reason: string }[] }>(
    '/api/v1/agriquill/telemetry/readings' + (photo ? '/photo' : ''),
    { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(photo ? 90000 : 15000) }
  );
}

export interface FleetFieldDto {
  id: string;
  coop: string;
  crop: string;
  stage: string;
  water_cm: number;
  lowest_ahead_cm: number;
  ndvi: number;
  area_ha: number;
  offline: boolean;
  status: 'ok' | 'watch' | 'alert' | 'offline';
}

export interface FleetFieldsResponse {
  total: number;
  counts: Record<'ok' | 'watch' | 'alert' | 'offline', number>;
  fields: FleetFieldDto[];
}

export async function getFleetFields(limit = 100, safeDepthCm?: number) {
  const query = new URLSearchParams({ limit: String(limit) });
  if (safeDepthCm !== undefined) query.set('awd_safe_depth_cm', String(safeDepthCm));
  return request<FleetFieldsResponse>(`/api/v1/agriquill/fleet/fields?${query.toString()}`);
}

export interface RecordStamps {
  voided_at?: string | null;
  void_reason?: string | null;
  voided_by?: string | null;
  corrected_at?: string | null;
  corrected_by?: string | null;
  correction_reason?: string | null;
}

export interface RecordListOptions {
  limit?: number;
  offset?: number;
  includeVoided?: boolean;
}

export const CERTIFICATE_KINDS = {
  organic: 'Organic certificate',
  gap: 'Good Agricultural Practice (ASEAN GAP or a national scheme)',
  export_licence: 'Export licence',
  exporter_registration: 'Exporter registration',
  china_exporter_registration: 'China GACC exporter registration',
  phytosanitary: 'Phytosanitary registration',
  water_test: 'Irrigation water test report',
  soil_test: 'Soil test report',
  other: 'Other document',
} as const;

export type CertificateKind = keyof typeof CERTIFICATE_KINDS;
export type CertificateAlert = 'expired' | 'urgent' | 'due';

export interface CertificateInput {
  kind: CertificateKind;
  number: string;
  issuer: string;
  country: string;
  issued: string;
  expires: string;
  added_by: string;
}

export interface Certificate extends CertificateInput, RecordStamps {
  id: string;
  farm_id: string;
  added_at: string;
  label: string;
  due: string;
  due_for: 'expiry' | 'renewal deadline';
  days_left: number;
  alert: CertificateAlert | null;
  deadline_status: string | null;
}

export interface CertificateCalendar {
  farm_id: string;
  today: string;
  alert_days: number[];
  certificates: Certificate[];
  alerts: Certificate[];
  total: number;
  offset: number;
  limit: number;
}

export type FumigationMethod = 'synthetic_chemical' | 'controlled_atmosphere' | 'hermetic' | 'heat' | 'other';

export type FumigationVerdict =
  | { result: 'blocked'; standard: string; code: string; item: string; clause: string | null }
  | { result: 'conditional'; standard: string; clause: string; condition: string }
  | { result: 'unchecked'; standard: string; reason: string }
  | { result: 'no_listed_item'; standard: string }
  | { result: 'no_standard'; standard: null };

export interface FumigationInput {
  store: string;
  parcels: string[];
  product: string;
  active_ingredient: string | null;
  method: FumigationMethod;
  applied_at: string;
  recorded_by: string;
}

export interface Fumigation extends FumigationInput, RecordStamps {
  id: string;
  farm_id: string;
  recorded_at: string;
  checks: Record<string, FumigationVerdict>;
  blocks_organic: string[];
}

export interface LotInput {
  id: string;
  parcels: string[];
  harvested_on: string;
  mass_kg: number;
  certifier: string | null;
  recorded_by: string;
}

export type LotStorage = 'hermetic' | 'sack' | 'bin' | 'silo' | 'other';

export interface MoistureInput {
  measured_at: string;
  moisture_pct: number;
  drying_method?: 'sun' | 'flatbed' | 'recirculating' | 'none' | 'other';
  storage?: LotStorage | null;
  recorded_by: string;
}

export interface MillInput {
  broken_pct: number;
  grade?: string | null;
  moisture_pct?: number | null;
  buyer_max_broken_pct?: number | null;
  buyer_max_moisture_pct?: number | null;
  recorded_by: string;
}

export interface Lot extends LotInput, RecordStamps {
  farm_id: string;
  recorded_at: string;
  moisture: (Omit<MoistureInput, 'recorded_by'> & { by: string })[];
  mill: (Omit<MillInput, 'recorded_by'> & { by: string }) | null;
  estimate: { kg: number | null; reason?: string; basis?: string[]; tolerance: number; limit_kg: number | null };
  flags: string[];
  moisture_now: number | null;
}

export interface LotList {
  farm_id: string;
  lots: Lot[];
  drying_order: { lot: string; moisture_pct: number; rain_mm_48h: number | null }[];
  store_max_moisture_pct: number;
  total: number;
  offset: number;
  limit: number;
}

export type RecordKind = 'certificates' | 'fumigations' | 'lots' | 'harvests';

export interface RecordRow {
  certificates: Certificate;
  fumigations: Fumigation;
  lots: Lot;
  harvests: Harvest;
}

export interface RecordChanges {
  certificates: Partial<Pick<CertificateInput, 'issuer' | 'country' | 'issued' | 'expires'>>;
  fumigations: Partial<Pick<FumigationInput, 'parcels' | 'active_ingredient' | 'method'>>;
  lots: Partial<Pick<LotInput, 'parcels' | 'harvested_on' | 'mass_kg' | 'certifier'>>;
  harvests: Partial<Pick<HarvestInput, 'fresh_kg' | 'moisture_pct' | 'cut_area_m2' | 'method' | 'variety'>>;
}

function recordsPath(farmId: string, kind: RecordKind, id?: string, tail = ''): string {
  return `/api/v1/agriquill/farms/${encodeURIComponent(farmId)}/${kind}${id === undefined ? '' : `/${encodeURIComponent(id)}`}${tail}`;
}

function listQuery({ limit, offset, includeVoided }: RecordListOptions): string {
  const query = new URLSearchParams();
  if (limit !== undefined) query.set('limit', String(limit));
  if (offset !== undefined) query.set('offset', String(offset));
  if (includeVoided) query.set('include_voided', 'true');
  const text = query.toString();
  return text ? `?${text}` : '';
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export async function getCertificates(farmId: string, options: RecordListOptions = {}, signal?: AbortSignal) {
  return request<CertificateCalendar>(recordsPath(farmId, 'certificates') + listQuery(options), { signal });
}

export async function addCertificate(farmId: string, body: CertificateInput) {
  return request<Certificate>(recordsPath(farmId, 'certificates'), post(body));
}

export async function getFumigations(farmId: string, options: RecordListOptions = {}, signal?: AbortSignal) {
  return request<Fumigation[]>(recordsPath(farmId, 'fumigations') + listQuery(options), { signal });
}

export async function addFumigation(farmId: string, body: FumigationInput) {
  return request<Fumigation>(recordsPath(farmId, 'fumigations'), post(body));
}

export type VaultNoteKind = 'scouting_notes' | 'verification_checks';
export const VAULT_NOTE_LIMIT = 4096;

export interface VaultNote {
  farm_id: string;
  by: string;
  at: string;
  kind: VaultNoteKind;
  text: string;
  path: string;
}

export interface VaultCouncil {
  farm_id: string;
  by: string;
  at: string;
  field_id: string | null;
  stage: string | null;
  verdicts: Record<string, string | null>;
  intercepts: string[];
  untraced_numbers: number;
  path: string;
}

export interface FarmVault {
  farm_id: string;
  path: string;
  markdown: string;
  farm: { updated_at: string; missing: Record<string, string> };
  notes: VaultNote[];
  checks: VaultNote[];
  councils: VaultCouncil[];
}

const vaultPath = (farmId: string, tail = '') => `/api/v1/agriquill/farms/${encodeURIComponent(farmId)}/vault${tail}`;

export async function getVault(farmId: string, signal?: AbortSignal) {
  return request<FarmVault>(vaultPath(farmId), { signal });
}

export async function addVaultNote(farmId: string, body: { text: string; kind: VaultNoteKind; added_by: string }) {
  return request<{ path: string; sha256: string; ledger_hash: string }>(vaultPath(farmId, '/notes'), post(body));
}

export async function getLots(farmId: string, options: RecordListOptions = {}, signal?: AbortSignal) {
  return request<LotList>(recordsPath(farmId, 'lots') + listQuery(options), { signal });
}

export async function addLot(farmId: string, body: LotInput) {
  return request<Lot>(recordsPath(farmId, 'lots'), post(body));
}

export async function addLotMoisture(farmId: string, lotId: string, body: MoistureInput) {
  return request<Lot>(recordsPath(farmId, 'lots', lotId, '/moisture'), post(body));
}

export async function addLotMill(farmId: string, lotId: string, body: MillInput) {
  return request<Lot>(recordsPath(farmId, 'lots', lotId, '/mill'), post(body));
}

export type HarvestMethod = 'whole_field_weighed' | 'crop_cut' | 'mill_receipt';

export interface HarvestInput {
  parcel: string;
  harvested_on: string;
  transplant_date?: string | null;
  method: HarvestMethod;
  fresh_kg: number;
  moisture_pct?: number | null;
  cut_area_m2?: number | null;
  variety?: string | null;
  plan?: SeasonPlan | null;
  recorded_by: string;
}

export interface HarvestYield {
  dry_kg_ha: number | null;
  kg_ha_14: number | null;
  area_ha: number | null;
  area_basis: string;
  reason: string | null;
  basis: string;
  standard_moisture_pct: number;
  standard_source: string;
}

export interface Harvest extends Omit<HarvestInput, 'recorded_by'>, RecordStamps {
  id: string;
  farm_id: string;
  recorded_by: string;
  recorded_at: string;
  yield: HarvestYield;
  flags: string[];
  provenance: string;
}

export interface HarvestList {
  farm_id: string;
  harvests: Harvest[];
  total: number;
  offset: number;
  limit: number;
}

export interface SeasonScoreRow {
  id: string;
  harvested_on: string;
  error_pct: number;
  measured_dry_kg_ha?: number;
  engine_kg_dm_ha?: number;
  measured_kg_ha_14?: number;
  national_kg_ha?: number;
}

export interface SeasonScore {
  pairs: number;
  mean_abs_pct_error: number | null;
  mean_signed_pct_error: number | null;
  seasons: SeasonScoreRow[];
  status: string;
  basis: string;
  reason?: string | null;
}

export interface Calibration {
  pairs: number;
  factor: number | null;
  raw_mape_pct: number | null;
  leave_one_out_mape_pct: number | null;
  baseline_mape_pct: number | null;
  status: 'promoted' | 'shadow';
  reason: string | null;
  rule: string;
  basis: string;
}

export interface HarvestScore {
  farm_id: string;
  scored_at: string;
  min_pairs: number;
  engines: Record<string, SeasonScore>;
  baseline: SeasonScore;
  calibration: Record<string, Calibration>;
  skipped: { id: string; harvested_on: string; reason: string }[];
  status: string;
  note: string;
}

export async function getHarvests(farmId: string, options: RecordListOptions = {}, signal?: AbortSignal) {
  return request<HarvestList>(recordsPath(farmId, 'harvests') + listQuery(options), { signal });
}

export async function addHarvest(farmId: string, body: HarvestInput) {
  return request<Harvest>(recordsPath(farmId, 'harvests'), post(body));
}

export async function getHarvestScore(farmId: string, signal?: AbortSignal) {
  return request<HarvestScore>(recordsPath(farmId, 'harvests', 'score'), { signal });
}

export async function correctRecord<K extends RecordKind>(farmId: string, kind: K, id: string, changes: RecordChanges[K], reason: string, correctedBy: string) {
  return request<RecordRow[K]>(recordsPath(farmId, kind, id), {
    method: 'PATCH',
    body: JSON.stringify({ changes, reason, corrected_by: correctedBy }),
  });
}

export async function voidRecord<K extends RecordKind>(farmId: string, kind: K, id: string, reason: string, voidedBy: string) {
  const query = new URLSearchParams({ reason, voided_by: voidedBy });
  return request<RecordRow[K]>(`${recordsPath(farmId, kind, id)}?${query.toString()}`, { method: 'DELETE' });
}

export interface RoadmapItem {
  item: string;
  status: 'unavailable';
  reason: string;
  title: string;
  kind: 'licence' | 'value' | 'photos' | 'dependency';
  needs: string;
}

export interface Roadmap {
  blocked: RoadmapItem[];
  harnesses: { item: string; title: string; fields: string[]; status: string }[];
}

export async function getRoadmap() {
  return request<Roadmap>('/api/v1/agriquill/roadmap');
}

export async function downloadEvidencePack(farmId: string, parcel: string, start: string | null, end: string | null, format: 'csv' | 'html'): Promise<Blob> {
  const query = new URLSearchParams({ parcel, format });
  if (start) query.set('start', start);
  if (end) query.set('end', end);
  const res = await send(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/evidence-pack?${query.toString()}`);
  return res.blob();
}

export interface ProcessingSite {
  id: string;
  name: string;
  properties: Record<string, unknown>;
  geometry: { type: 'Polygon'; coordinates: number[][][] };
  centroid: [number, number];
  area_ha: number;
  area_basis: string;
  precision_level: string;
  suppliers: { farm_id: string; parcel_id: string }[];
}

export async function getSites(signal?: AbortSignal) {
  return request<{ sites: ProcessingSite[] }>('/api/v1/agriquill/sites', { signal });
}

export async function uploadSites(collection: unknown, uploadedBy: string) {
  return request<{ sites: ProcessingSite[]; sha256: string }>('/api/v1/agriquill/sites', post({ collection, uploaded_by: uploadedBy }));
}

export async function linkParcelSite(farmId: string, parcelId: string, siteId: string | null, linkedBy: string) {
  return request<{ site_id: string | null }>(`/api/v1/agriquill/farms/${encodeURIComponent(farmId)}/parcels/${encodeURIComponent(parcelId)}/delivers-to`, {
    method: 'PATCH',
    body: JSON.stringify({ site_id: siteId, linked_by: linkedBy }),
  });
}

export type SeasonEvent =
  | { kind: 'irrigate'; date: string; mm: number }
  | { kind: 'fertiliser'; date: string; product: string; rate_kg_ha: number; n_pct: number }
  | { kind: 'spray'; date: string; product: string; rate_g_ai_ha: number; dt50_days: number; phi_days: number | null; fish_toxic: boolean }
  | { kind: 'weed'; date: string; method: 'hand' | 'mechanical' | 'herbicide' | 'other'; removed_pct: number }
  | { kind: 'weed_emergence'; date: string; density_m2: number; cousens_i: number | null; cousens_a: number | null };

export interface PidSettings {
  setpoint_cm: number;
  kp: number;
  ki: number;
  kd: number;
  max_mm_day: number;
}

export interface SeasonTrench {
  depth_cm: number;
  width_cm: number;
  share_pct: number;
}

export interface SeasonPlan {
  transplant_date: string;
  duration_days: number;
  seedbed_days: number;
  hills_per_m2: number | null;
  plants_per_hill: number | null;
  water: { regime: 'continuous' | 'awd' | 'pid'; awd_threshold_cm: number | null; reflood_cm: number | null; pid?: PidSettings | null };
  bund_height_cm: number;
  trench: SeasonTrench | null;
  fish: boolean;
  percolation_mm_day: number | null;
  soil_n_kg_ha: number | null;
  events: SeasonEvent[];
  weather_years: number[];
}

export interface SeasonVar {
  value: number | boolean | Record<string, number> | null;
  unit?: string;
  reason?: string;
  bound?: string;
  status?: string;
}

export interface SeasonRow {
  date: string;
  das: number;
  stage: string | null;
  vars: Record<string, SeasonVar>;
  balance?: { in_mm: number; out_mm: number; storage_mm: number } | null;
}

export interface SeasonWindow {
  kind: 'n_demand_pi' | 'flowering_heat' | 'phi_block' | 'fish_toxic_spray' | 'harvest';
  start: string | null;
  end: string | null;
  detail: string;
  days?: string[];
}

export interface EngineRun {
  engine: string;
  status: string;
  days: SeasonRow[];
  windows: SeasonWindow[];
  summary: { yield_kg_ha: SeasonVar; maturity_date: string | null; planned_harvest: string; heat_days?: number; maturity_note?: string | null };
  method: Record<string, unknown>;
  sources: Record<string, string>;
}

export interface EngineFailure {
  status: 'failed';
  reason: string;
}

export interface CompareCell {
  min: number | null;
  max: number | null;
  engines: Record<string, unknown>;
}

export interface SeasonYear {
  year: number;
  lat: number | null;
  lon: number | null;
  location_basis: string | null;
  soil_note?: string | null;
  inputs_source: { weather: { provider: string; url: string; retrieved_at: string; sha256: string } | null; soil: string | null; hydraulics: string | null };
  missing: { field: string; reason: string }[];
  plan: SeasonPlan;
  engines: Record<string, EngineRun | EngineFailure>;
  compare: { days: { date: string; vars: Record<string, CompareCell> }[]; summary: { yield_kg_ha: { min: number | null; max: number | null; by_engine: Record<string, number | null>; unit: string } } };
}

export interface SeasonReplay {
  farm_id: string;
  parcel_id: string;
  plan_sha256: string;
  years: SeasonYear[];
  spread: Record<string, { yield_kg_ha: { min: number; max: number; years: Record<string, number>; unit: string } }>;
  status: string;
  comparison: string;
  cached: boolean;
}

export async function runSeason(farmId: string, parcelId: string, plan: SeasonPlan, signal?: AbortSignal) {
  return request<SeasonReplay>(`/api/v1/agriquill/farms/${encodeURIComponent(farmId)}/parcels/${encodeURIComponent(parcelId)}/season-run`, { ...post(plan), signal });
}

export interface SourceRef {
  provider: string;
  url: string;
  retrieved_at: string;
  sha256: string;
}

export interface VolcanoNear {
  volcano: { number: number; name: string; lat: number; lon: number; country: string | null; last_eruption_year: number | string | null; url: string } | null;
  km: number | null;
  missing: { field: string; reason: string }[];
  source: SourceRef | null;
}

export async function getNearestVolcano(lat: number, lon: number): Promise<VolcanoNear> {
  return request<VolcanoNear>(`/api/v1/agriquill/volcano/nearest?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`);
}

export interface WeatherNowEnvelope {
  provider: string;
  current: Record<string, unknown> | null;
  units?: Record<string, string | null>;
  time?: string;
  timezone?: string;
  interval_s?: number | null;
  stale?: boolean;
  stale_reason?: string;
  missing: { field: string; reason: string }[];
  licence?: string;
  source: SourceRef | null;
}

export async function getWeatherNow(lat: number, lon: number): Promise<WeatherNowEnvelope> {
  return request<WeatherNowEnvelope>(`/api/v1/agriquill/weather/now?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`, { signal: AbortSignal.timeout(12000) });
}

export const getFarmWeather = (farmId: string, signal?: AbortSignal) =>
  request<WeatherNowEnvelope>(`/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/weather`, { signal });

export interface RiversEnvelope {
  stations: RiverStation[];
  /** How the flood line did against official readings from years it was not set on. */
  check: { days: number; over: number; caught: number; under: number; false_alarms: number };
  missing: { field: string; reason: string }[];
  read_at: string;
}

export async function getRivers(): Promise<RiversEnvelope> {
  return request<RiversEnvelope>('/api/v1/agriquill/rivers/myanmar', { signal: AbortSignal.timeout(45000) });
}

const ADMIN = '/api/v1/agriquill/admin';

function adminSend<T>(method: 'POST' | 'PUT', path: string, body: unknown) {
  return request<T>(ADMIN + path, { method, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
}

export interface ReportTotals {
  farms: number;
  users: number;
  parcels: number;
  area_ha: number | null;
  farms_unknown_area: number;
  reporting_farms: number;
  harvest_kg: Record<string, number>;
}

export interface ReportFarm {
  farm_id: string;
  name: string | null;
  country: string | null;
  region: string | null;
  location_status: string;
  parcels: number | null;
  area_ha: number | null;
  users: number;
  harvest_records: number;
  harvest_kg: Record<string, number>;
}

export interface FarmReport {
  cutoff: string;
  totals: ReportTotals;
  countries: {
    country: string;
    totals: ReportTotals;
    regions: { region: string; totals: ReportTotals; farms: ReportFarm[] }[];
  }[];
  unlocated: { totals: ReportTotals; farms: ReportFarm[] };
}

export interface ReportFarmDetail extends Omit<ReportFarm, 'users'> {
  users: { account: string; name: string }[];
  location: [number, number] | null;
  parcel_list: { id: string; area_ha: number | null; crop_id: string | null }[];
  harvests: {
    id: string;
    parcel: string;
    harvested_on: string;
    method: string;
    fresh_kg: number;
    corrected_at: string | null;
    counted: boolean;
  }[];
}

export function getFarmReport(signal?: AbortSignal) {
  return request<FarmReport>(`${ADMIN}/report`, { signal });
}

export async function getFarmReportCsv(): Promise<string> {
  return (await send(`${ADMIN}/report/export`)).text();
}

export function getReportFarm(farmId: string, signal?: AbortSignal) {
  return request<ReportFarmDetail>(`${ADMIN}/report/farms/${encodeURIComponent(farmId)}`, { signal });
}

export function reviewFarmRegion(farmId: string, region: string, reason: string) {
  return adminSend<{ region: string }>('PUT', `/report/farms/${encodeURIComponent(farmId)}/region`, { region, reason });
}

export interface OfficialRelease {
  series: string;
  sector: string;
  period: string;
  price_basis: string;
  unit: string;
  value: number;
  edition: string;
  published_on: string;
  source_url: string;
}

export interface NationalAccounts {
  period: string;
  official: OfficialRelease | null;
  official_reason: string | null;
  vintages: OfficialRelease[];
  farms: {
    value_mmk: number | null;
    reason: string | null;
    complete_farms: number;
    enrolled_farms: number;
    excluded: { farm_id: string; reason: string }[];
  };
  share_pct: number | null;
  share_reason: string | null;
}

export interface AccountsQuery {
  period: string;
  price_basis: string;
  series?: string;
}

export function getNationalAccounts(query: AccountsQuery, signal?: AbortSignal) {
  return request<NationalAccounts>(`${ADMIN}/national-accounts?${new URLSearchParams({ ...query })}`, { signal });
}

export function importOfficialRelease(release: OfficialRelease) {
  return adminSend<OfficialRelease>('POST', '/national-accounts/releases', { ...release, country: 'MM' });
}

export interface FarmReturn {
  farm_id: string;
  period: string;
  price_basis: string;
  output_mmk: number | null;
  intermediate_mmk: number | null;
  source: string;
}

export function recordFarmReturn(row: FarmReturn) {
  return adminSend<{ revision: number }>('POST', '/national-accounts/returns', { ...row, kind: 'farm' });
}

export interface OutlookFigures {
  observed_t: number;
  planned_t: number;
  expected_t: number;
  capacity_t: number | null;
  gap_t: number | null;
}

export interface HarvestOutlook {
  id: string;
  issued_at: string;
  window_from: string;
  window_to: string;
  capacity_source: string | null;
  issued: OutlookFigures;
  now: OutlookFigures;
  coverage: { farms_in_plan: number; enrolled_farms: number; farms_without_plan: string[] };
}

export interface OutlookPlan {
  window_from: string;
  window_to: string;
  capacity_t: number | null;
  capacity_source: string | null;
  plans: { farm_id: string; parcel: string; area_ha: number; yield_t_ha: number }[];
}

export function getHarvestOutlooks(signal?: AbortSignal) {
  return request<{ outlooks: HarvestOutlook[] }>(`${ADMIN}/harvest-outlook`, { signal });
}

export function issueHarvestOutlook(plan: OutlookPlan) {
  return adminSend<{ id: string }>('POST', '/harvest-outlook', plan);
}

interface RecoverySection<Row> {
  state: 'ok' | 'off' | 'unavailable';
  reason: string | null;
  rows: Row[];
}

export type UploadPath = 'records' | 'photos';

export interface UploadOutage {
  path: UploadPath;
  started: string;
  ended: string | null;
  cause: 'no_check' | 'check_failed';
  verified: boolean;
  repair_due: string;
  repair_late: boolean;
}

export interface PhotoWaiting {
  reference: string;
  farm_id: string | null;
  device: string;
  since: string;
  deadline: string;
  adjusted_deadline: string;
  waited_s: number;
  counted_s: number;
  late: boolean;
}

export interface ReleaseEvent {
  event: string;
  at: string;
  actor: string;
  release: string;
  left: string | null;
  reason: string | null;
  problems: string[] | null;
  changed: string[] | null;
  test_group: string | null;
}

export interface RecoveryView {
  checked_at: string;
  uploads: RecoverySection<{ path: UploadPath; state: 'working' | 'down' | 'not_checked'; checked_at: string | null }> & {
    outages: UploadOutage[];
    photos_waiting: PhotoWaiting[];
  };
  releases: RecoverySection<ReleaseEvent> & { current: string | null; paused: boolean };
  market: RecoverySection<never>;
  services: { name: string; affects: string; state: string; failures: number }[];
  feeds: RecoverySection<{ farm_id: string; device: string; state: string; last_seen: string | null }>;
  gaps: RecoverySection<{
    farm_id: string;
    device: string;
    expected: number;
    received: number;
    missing: number;
    longest: { from: string; to: string; missing: number };
  }> & { every_min?: number };
  rejected: RecoverySection<{
    reference: string;
    farm_id: string | null;
    device: string;
    at: string;
    fields: string[];
    partly_saved: boolean;
  }> & { refused_since_start?: number; audits_waiting?: number };
  jobs: RecoverySection<{
    run_id: string;
    job: string;
    status: 'FAILED' | 'STALLED';
    error: string | null;
    waiting_s: number;
  }>;
}

export function getRecovery(signal?: AbortSignal) {
  return request<RecoveryView>(`${ADMIN}/recovery`, { signal });
}

export function retryJob(runId: string) {
  return adminSend<{ run_id: string; status: string }>('POST', `/recovery/jobs/${encodeURIComponent(runId)}/retry`, {});
}

export interface IncidentSignal {
  id: string;
  kind: string;
  source: string | null;
  since: string;
  farms: { farm_id: string; devices: string[] }[];
}

export interface IncidentCase extends IncidentSignal {
  status: 'open' | 'resolved';
  revision: number;
  reviewer: string;
  opened_at: string;
  followups: Record<string, { status: string; evidence: string | null }>;
  timeline: { at: string; event: string; actor: string; note: string | null }[];
}

export interface IncidentBoard {
  signals: IncidentSignal[];
  cases: IncidentCase[];
  reviewers: string[];
  me: string;
}

export function getFloods(signal?: AbortSignal) {
  return request<FloodBoard>(`${ADMIN}/floods`, { signal });
}

export function getIncidents(signal?: AbortSignal) {
  return request<IncidentBoard>(`${ADMIN}/incidents`, { signal });
}

export function openIncident(signalId: string, reviewer: string) {
  return adminSend<IncidentCase>('POST', '/incidents', { signal_id: signalId, reviewer });
}

export function assignIncident(caseId: string, reviewer: string, revision: number, reason: string) {
  return adminSend<IncidentCase>('PUT', `/incidents/${encodeURIComponent(caseId)}/reviewer`, {
    reviewer,
    expected_revision: revision,
    reason,
  });
}

export function resolveIncident(caseId: string, note: string) {
  return adminSend<IncidentCase>('POST', `/incidents/${encodeURIComponent(caseId)}/resolve`, { note });
}
