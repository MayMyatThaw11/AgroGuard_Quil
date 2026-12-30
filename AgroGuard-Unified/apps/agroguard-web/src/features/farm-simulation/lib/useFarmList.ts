import { useCallback, useEffect, useState } from 'react';
import { listContracts, type ContractListing } from './api.ts';

export interface FarmList {
  status: 'loading' | 'ready' | 'error';
  farms: ContractListing[];
  reload: () => void;
}

const LIST_MS = 15000;

export function useFarmList(): FarmList {
  const [state, setState] = useState<Pick<FarmList, 'status' | 'farms'>>({ status: 'loading', farms: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    setState((previous) => ({ ...previous, status: 'loading' }));
    listContracts(AbortSignal.any([ac.signal, AbortSignal.timeout(LIST_MS)])).then(
      (body) => {
        if (!ac.signal.aborted) setState({ status: 'ready', farms: body.contracts });
      },
      () => {
        if (!ac.signal.aborted) setState({ status: 'error', farms: [] });
      },
    );
    return () => ac.abort();
  }, [attempt]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}
