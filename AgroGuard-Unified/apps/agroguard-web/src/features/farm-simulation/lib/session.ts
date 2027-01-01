import { setAssignment, accessCode, getAuthMe, setAccessCode, setProducerToken, type AuthMe } from './api.ts';
import { ApiError } from './apiError.ts';
import { TOKEN_KEY } from './quota.ts';

export const REPORTER_KEY = 'agriquill.reporter';
export const WRONG_OWNER = 'That name does not own this code';
export const STORAGE_BLOCKED = 'Your browser blocked saving the sign-in';
export const WRONG_CODE = 'That access code is not right. Check it with your farm manager.';
export const OFFLINE_UNSIGNED =
  'The farm service cannot be reached, and nobody has signed in on this device. Connect and try again.';

export interface Session {
  offlineExpired?: boolean;
  buyer_kind?: string | null;
  assignment_revision?: number;
  name: string;
  roles: string[];
  farms?: string[] | null;
  account?: string | null;
  workspace?: AuthMe['workspace'];
}

export type SessionState = Session | { open: true } | null;

let active: Session | null = null;
export const FIELD_ACCESS_MS = 72 * 3600000;
let checkedAt = 0;

export function fieldVerifiedAt(): number {
  return active?.workspace === 'farmer' ? checkedAt : 0;
}

function validTime(at: number) {
  const age = Date.now() - at;
  return Number.isSafeInteger(at) && age >= 0 && age < FIELD_ACCESS_MS;
}
const FIELD_SESSION = 'agriquill.fieldSession.v1';
const PLOTS = 'agriquill.capturePlots.v1';
export const FLOOD_OUTLOOK = 'agriquill.floodOutlook.v1';

export type CapturePlot = { id: string; device_id: string; crop_id?: string; resume?: true };

function samePlot(a: CapturePlot, b: CapturePlot) {
  return !!a.crop_id && a.crop_id === b.crop_id && a.id === b.id && a.device_id === b.device_id;
}

export function rememberPlot(farm: string, plot: CapturePlot, open: boolean) {
  try {
    const cached = JSON.parse(localStorage.getItem(PLOTS) ?? 'null');
    const plots = fieldPlots(farm);
    const target = plots.find(p => samePlot(p, plot));
    if (!target || (!open && !target.resume)) return;
    for (const p of plots) delete p.resume;
    if (open) target.resume = true;
    localStorage.setItem(PLOTS, JSON.stringify({ ...cached, plots }));
  } catch {
    return;
  }
}

function cachedField(farm: string): { name?: string | null; plots: CapturePlot[] } | null {
  const account = active?.account;
  if (!account || active?.workspace !== 'farmer' || active.farms?.[0] !== farm) return null;
  try {
    const prior = JSON.parse(localStorage.getItem(PLOTS) ?? 'null');
    return prior?.account === account &&
      prior.revision === active.assignment_revision &&
      prior.farm === farm &&
      Array.isArray(prior.plots) &&
      validTime(prior.at)
      ? prior
      : null;
  } catch {
    return null;
  }
}

export const fieldFarmName = (farm: string): string | null => cachedField(farm)?.name ?? null;

export function fieldPlots(farm: string, plots?: CapturePlot[], name?: string | null): CapturePlot[] {
  const account = active?.account;
  if (!account || active?.workspace !== 'farmer' || active.farms?.[0] !== farm) return [];
  if (!plots) return cachedField(farm)?.plots ?? [];
  try {
    const selected = fieldPlots(farm).find(p => p.resume);
    const next: CapturePlot[] = plots.map(({ id, device_id, crop_id }) => {
      const plot = { id, device_id, ...(crop_id ? { crop_id } : {}) };
      return selected && samePlot(selected, plot) ? { ...plot, resume: true } : plot;
    });
    localStorage.setItem(
      PLOTS,
      JSON.stringify({ account, revision: active.assignment_revision, farm, name, at: Date.now(), plots: next })
    );
    return next;
  } catch {
    return plots;
  }
}

function verified(name: string, me: AuthMe): Session {
  const { sign_in_required: _required, ...profile } = me;
  const session = { ...profile, name };
  checkedAt = Date.now();
  setAssignment(me.account, me.assignment_revision);
  try {
    localStorage.removeItem(FIELD_SESSION);
    const cached = JSON.parse(localStorage.getItem(PLOTS) ?? 'null');
    if (
      cached &&
      (cached.account !== me.account ||
        cached.revision !== me.assignment_revision ||
        cached.farm !== me.farms?.[0] ||
        me.workspace !== 'farmer')
    ) {
      localStorage.removeItem(PLOTS);
    }
    if (me.workspace === 'farmer' && me.farms?.length === 1 && me.account) {
      localStorage.setItem(
        FIELD_SESSION,
        JSON.stringify({
          name,
          account: me.account,
          revision: me.assignment_revision,
          farm: me.farms[0],
          at: checkedAt,
        })
      );
    }
  } catch {
    return session;
  }
  return session;
}

export function sameName(typed: string, server: string | null): boolean {
  if (server === null) return true;
  return typed.trim().toLowerCase() === server.trim().toLowerCase();
}

export function activeSession(): Session | null {
  return active;
}

function storeReporter(name: string): void {
  try {
    if (name) localStorage.setItem(REPORTER_KEY, name);
    else localStorage.removeItem(REPORTER_KEY);
  } catch {
    return;
  }
}

function storedReporter(): string {
  try {
    return localStorage.getItem(REPORTER_KEY) ?? '';
  } catch {
    return '';
  }
}

// Offline field work: when the server cannot be reached, carry on as the person who
// already signed in on this device. With no stored sign-in there is nobody to carry on
// as, so the caller must not show farm screens. The server still checks every request.
export function resumeStoredSession(): Session | null {
  const name = storedReporter();
  if (!name || !accessCode()) return null;
  try {
    const entry = JSON.parse(localStorage.getItem(FIELD_SESSION) ?? 'null');
    if (entry?.name === name && entry.account && entry.farm) {
      if (!validTime(entry.at)) {
        setAssignment();
        active = { name, roles: [], offlineExpired: true };
        return active;
      }
      checkedAt = entry.at;
      setAssignment(entry.account, entry.revision);
      active = {
        name,
        account: entry.account,
        assignment_revision: entry.revision,
        workspace: 'farmer',
        farms: [entry.farm],
        roles: [],
      };
      return active;
    }
  } catch {
    setAssignment();
    return null;
  }
  setAssignment();
  active = { name, roles: [] };
  return active;
}

export async function signIn(name: string, code: string): Promise<Session> {
  const typed = name.trim();
  const cleanCode = code.trim();
  const me = await getAuthMe(cleanCode).catch((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) throw new Error(WRONG_CODE);
    throw err;
  });
  if (!typed || !sameName(typed, me.name)) throw new Error(WRONG_OWNER);
  const who = me.name ?? typed;
  setAccessCode(cleanCode);
  storeReporter(who);
  if (accessCode() !== cleanCode || storedReporter() !== who) {
    endSession();
    throw new Error(STORAGE_BLOCKED);
  }
  active = verified(who, me);
  return active;
}

/** Signing out by choice also ends the AgroGuard login, for shared phones. */
export function signOut(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* nothing saved to clear */
  }
  endSession();
}

// A farm-only 401 must not touch the AgroGuard login: the farm map shares its storage.
export function endSession(): void {
  setAssignment();
  try {
    localStorage.removeItem(FLOOD_OUTLOOK);
    localStorage.removeItem(PLOTS);
    localStorage.removeItem(FIELD_SESSION);
  } catch {
    /* nothing saved to clear */
  }
  setAccessCode('');
  setProducerToken('');
  storeReporter('');
  active = null;
}

export async function currentSession(signal?: AbortSignal): Promise<SessionState> {
  try {
    const me = await getAuthMe(undefined, signal);
    signal?.throwIfAborted();
    if (!me.sign_in_required && !me.account) {
      active = null;
      setAssignment();
      return { open: true };
    }
    const name = me.name ?? storedReporter();
    if (!name) return null;
    active = verified(name, me);
    return active;
  } catch (err) {
    if (!signal?.aborted && err instanceof ApiError && err.status === 401) {
      endSession();
      return null;
    }
    throw err;
  }
}
