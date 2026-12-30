import { useCallback, useEffect, useState } from 'react';
import { adminProblem } from './adminText.ts';

export interface Loaded<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

export function useLoaded<T>(read: (signal: AbortSignal) => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; error: unknown; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((old) => ({ ...old, loading: true }));
    read(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ data, error: null, loading: false });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState((old) => ({ ...old, error, loading: false }));
      }
    );
    return () => controller.abort();
  }, [read, turn]);

  const reload = useCallback(() => setTurn((n) => n + 1), []);
  return { ...state, reload };
}

export function useAction(my: boolean) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function run(work: () => Promise<unknown>, done: string, after?: () => void) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await work();
      setMessage(done);
      after?.();
    } catch (error) {
      setMessage(adminProblem(error, my));
    } finally {
      setBusy(false);
    }
  }

  return { busy, message, run };
}
