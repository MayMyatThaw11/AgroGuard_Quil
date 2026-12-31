import { useCallback, useEffect, useState } from 'react';
import { fieldStatus, type FieldStatus } from '../../lib/agroguard.ts';
import { getCertificates, getContract, getLots, getMonitoring, type CertificateCalendar, type FarmMonitoring, type HarvestReference, type LotList } from '../../lib/api.ts';
import { sharedContracts } from '../../lib/contractList.ts';
import type { ContractSpec } from '../../lib/contractFarm.ts';
import type { FarmMapEngine } from '../../lib/farmmap/engine/engineTypes.ts';
import {
  contractFeatures,
  linkedField,
  paddyInputs,
  parcelStatuses,
  replicaStatus,
  setLinkedField,
  type FarmRecords,
  type OwnFeatures,
  type OwnStatus,
} from '../../lib/farmmap/ownFarms.ts';
import { browserStorage } from '../../lib/paddySettingsBoot.ts';
import { ApiError } from '../../lib/apiError.ts';

const POLL_MS = 20000;
const harvests = new Map<string, HarvestReference>();

export const loadedHarvests: ReadonlyMap<string, HarvestReference> = harvests;

export function rememberHarvest(farmId: string, ref: HarvestReference): void {
  harvests.set(farmId, ref);
}

const records = new Map<string, FarmRecords>();

export const loadedRecords: ReadonlyMap<string, FarmRecords> = records;

export function rememberRecords(farmId: string, certs: CertificateCalendar, lots: LotList): void {
  if (certs.total > certs.certificates.length || lots.total > lots.lots.length) records.delete(farmId);
  else records.set(farmId, { certificates: certs.certificates, lots: lots.lots });
}

async function loadRecords(farmId: string, signal: AbortSignal): Promise<void> {
  const [certs, lots] = await Promise.all([getCertificates(farmId, { limit: 500 }, signal), getLots(farmId, { limit: 500 }, signal)]);
  if (!signal.aborted) rememberRecords(farmId, certs, lots);
}

export interface OwnFarmLive {
  id: string;
  seed: boolean;
  spec: ContractSpec;
  sha256: string;
  monitoring: FarmMonitoring | null;
  monitoringError: string | null;
  fieldId: number | null;
  field: FieldStatus | null;
  fieldError: string | null;
  status: OwnStatus;
  reasons: string[];
  checkedAt: string;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function loadFarm(id: string, seed: boolean, signal: AbortSignal): Promise<OwnFarmLive | null> {
  const contract = await getContract(id, signal);
  if (contract.farm_id !== id || !contract.contract) return null;
  const spec = contract.contract;
  if (!records.has(id)) loadRecords(id, signal).catch(() => undefined);
  const storage = browserStorage();
  const fieldId = storage ? linkedField(storage, id) : null;
  const [monitoring, field] = await Promise.allSettled([
    getMonitoring(id, signal),
    fieldId === null ? Promise.resolve(null) : fieldStatus(fieldId, signal),
  ]);
  const mon = monitoring.status === 'fulfilled' ? monitoring.value : null;
  const fs = field.status === 'fulfilled' ? field.value : null;
  const now = new Date();
  const assessment = fs?.latestAssessment ? { status: fs.latestAssessment.status, createdAt: fs.latestAssessment.createdAt } : null;
  const verdict = replicaStatus({ assessment, activeDevices: fs ? fs.activeDevices : null, paddies: paddyInputs(mon), now });
  return {
    id,
    seed,
    spec,
    sha256: contract.sha256,
    monitoring: mon,
    monitoringError: monitoring.status === 'rejected' ? message(monitoring.reason) : null,
    fieldId,
    field: fs,
    fieldError: field.status === 'rejected' ? message(field.reason) : null,
    status: verdict.status,
    reasons: verdict.reasons,
    checkedAt: now.toISOString(),
  };
}

function features(farms: OwnFarmLive[]): OwnFeatures {
  const out: OwnFeatures = { polygons: [], points: [] };
  for (const farm of farms) {
    const a = farm.field?.latestAssessment;
    const base = {
      assessment: a ? { status: a.status, createdAt: a.createdAt } : null,
      activeDevices: farm.field ? farm.field.activeDevices : null,
      now: new Date(farm.checkedAt),
    };
    const paddies = paddyInputs(farm.monitoring);
    const depths = Object.fromEntries(paddies.map((p) => [p.id, p.depthCm]));
    const one = contractFeatures(farm.id, farm.spec, parcelStatuses(farm.spec, base, paddies), farm.seed, depths);
    out.polygons.push(...one.polygons);
    out.points.push(...one.points);
  }
  return out;
}

export function useOwnFarms(engine: FarmMapEngine | null) {
  const [farms, setFarms] = useState<OwnFarmLive[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [incomplete, setIncomplete] = useState(false);
  const [unavailable, setUnavailable] = useState<Set<string> | null>(new Set());
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    let pollController: AbortController | null = null;
    const denied = (err: unknown) => err instanceof ApiError && [401,403,404].includes(err.status);
    const run = async () => {
      pollController?.abort();
      const controller = new AbortController();
      pollController = controller;
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
        const { contracts } = await sharedContracts(signal, tick > 0);
        if (!alive || controller.signal.aborted) return;
        const valid = contracts.filter(c => c.valid);
        const scope = new Map(valid.map(c => [c.farm_id, c.seed !== false]));
        setFarms(previous => previous.filter(f => scope.get(f.id) === f.seed));
        for (const cache of [records, harvests]) {
          for (const id of cache.keys()) if (!scope.has(id)) cache.delete(id);
        }
        const failed = new Set<string>();
        const loaded = new Array<OwnFarmLive | null>(valid.length).fill(null);
        let cursor = 0;
        const worker = async () => {
          while (alive && !signal.aborted && cursor < valid.length) {
            const index = cursor++;
            const c = valid[index];
            try {
              loaded[index] = await loadFarm(c.farm_id, c.seed !== false, signal);
            } catch (err) {
              if (!denied(err)) failed.add(c.farm_id);
              else {
                records.delete(c.farm_id);
                harvests.delete(c.farm_id);
              }
            }
          }
        };
        await Promise.all(Array.from({length: Math.min(4, valid.length)}, worker));
        for (const c of valid.slice(cursor)) failed.add(c.farm_id);
        if (!alive || controller.signal.aborted) return;
        setUnavailable(failed);
        setIncomplete(loaded.some(f => !f));
        setFarms(loaded.filter((f): f is OwnFarmLive => f !== null));
        setError(null);
      } catch (err) {
        if (alive && !controller.signal.aborted) {
          setUnavailable(denied(err) ? new Set() : null);
          setFarms([]);
          records.clear();
          harvests.clear();
          setError(message(err));
        }
      } finally {
        if (pollController === controller) pollController = null;
        if (alive && !controller.signal.aborted) setLoaded(true);
      }
    };
    void run();
    const timer = window.setInterval(() => void run(), POLL_MS);
    return () => {
      alive = false;
      pollController?.abort();
      window.clearInterval(timer);
    };
  }, [tick]);

  useEffect(() => {
    engine?.setOwnFarms(features(farms));
  }, [engine, farms]);

  const link = useCallback((farmId: string, fieldId: number | null) => {
    const storage = browserStorage();
    if (storage) setLinkedField(storage, farmId, fieldId);
    reload();
  }, [reload]);

  const offline = useCallback((id: string) => unavailable === null || unavailable.has(id), [unavailable]);
  return { farms, error, reload, link, loaded, incomplete, offline };
}
