import { useEffect, useState } from 'react';
import { lintAgri } from './api.ts';
import { scenarioReport } from './scenarioReport.ts';

export function useContractLint(text: string, delayMs = 400) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    text: string;
    revision: number;
    report: ReturnType<typeof scenarioReport>;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const out = await lintAgri(text, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]));
        if (!controller.signal.aborted) {
          setResult({ text, revision, report: scenarioReport('ready', out.is_valid, out.diagnostics) });
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult({ text, revision, report: scenarioReport('offline', null, []) });
        }
      }
    }, delayMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, delayMs, revision]);

  const report = result?.text === text && result.revision === revision
    ? result.report : scenarioReport('checking', null, []);
  return { ...report, retry: () => setRevision(value => value + 1) };
}

export type ContractReport = ReturnType<typeof useContractLint>;
