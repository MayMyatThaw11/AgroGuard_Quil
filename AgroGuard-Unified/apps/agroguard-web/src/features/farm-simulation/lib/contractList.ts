import { accessCode, listContracts } from './api.ts';
import { activeSession } from './session.ts';

const FRESH_MS = 5000;

export function createSharedList<T>(fetchList: (signal: AbortSignal) => Promise<T>, who: () => string, now: () => number = Date.now) {
  interface Entry {
    who: string;
    at: number | null;
    users: number;
    abort: AbortController;
    result: Promise<T>;
  }
  let shared: Entry | null = null;

  const start = (): Entry => {
    const abort = new AbortController();
    const entry: Entry = { who: who(), at: null, users: 0, abort, result: fetchList(abort.signal) };
    entry.result.then(
      () => { entry.at = now(); },
      () => { if (shared === entry) shared = null; },
    );
    return entry;
  };

  return async (signal: AbortSignal, fresh = false): Promise<T> => {
    signal.throwIfAborted();
    const usable = !fresh && shared?.who === who() && (shared.at === null || now() - shared.at < FRESH_MS);
    const entry = usable && shared ? shared : (shared = start());
    entry.users += 1;
    let leave = () => {};
    const left = new Promise<never>((_, reject) => {
      leave = () => reject(signal.reason);
      signal.addEventListener('abort', leave, { once: true });
    });
    try {
      const value = await Promise.race([entry.result, left]);
      if (entry.who !== who()) throw new Error('The account changed while farms were loading');
      return value;
    } finally {
      signal.removeEventListener('abort', leave);
      entry.users -= 1;
      if (entry.at === null && entry.users === 0) {
        if (shared === entry) shared = null;
        entry.abort.abort();
      }
    }
  };
}

export const sharedContracts = createSharedList(listContracts, () => `${accessCode()}|${activeSession()?.account ?? ''}`);
