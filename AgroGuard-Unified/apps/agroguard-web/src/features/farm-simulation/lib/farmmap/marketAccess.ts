import { marketEnabled } from './market.ts';

export type MarketAccess = 'checking' | 'on' | 'off' | 'unavailable';

const CHECK_MS = 15000;

export function createMarketAccess(check: () => Promise<{ enabled: boolean }>, limitMs = CHECK_MS) {
  let state: MarketAccess = 'checking';
  let running: Promise<void> | null = null;
  let asked = false;
  const listeners = new Set<() => void>();
  const set = (next: MarketAccess) => {
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener();
  };
  const refresh = (): Promise<void> => {
    if (running) return running;
    asked = true;
    set('checking');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Market check timed out')), limitMs);
    });
    running = Promise.race([check(), limit])
      .then(
        (result) => set(result.enabled ? 'on' : 'off'),
        () => set('unavailable'),
      )
      .finally(() => {
        clearTimeout(timer);
        running = null;
      });
    return running;
  };
  return {
    get: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh,
    ensure: () => running ?? (asked ? Promise.resolve() : refresh()),
  };
}

export const marketAccess = createMarketAccess(marketEnabled);
