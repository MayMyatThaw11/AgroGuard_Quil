import { useEffect, useSyncExternalStore } from 'react';
import { marketAccess, type MarketAccess } from '../../lib/farmmap/marketAccess.ts';

export function useMarketAccess(): MarketAccess {
  useEffect(() => void marketAccess.ensure(), []);
  return useSyncExternalStore(marketAccess.subscribe, marketAccess.get);
}
