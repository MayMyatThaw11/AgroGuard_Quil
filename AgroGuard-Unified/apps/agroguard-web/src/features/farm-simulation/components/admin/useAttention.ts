import { getFarmReport, getFloods, getIncidents, getRecovery } from '../../lib/api.ts';
import { attention, waitingFarms, type LoadName } from './attention.ts';
import { useLoaded } from './adminHooks.ts';

const skip = async () => null;

export function useAttention(my: boolean, withPeople: boolean) {
  const recovery = useLoaded(getRecovery);
  const board = useLoaded(getIncidents);
  const floods = useLoaded(getFloods);
  const report = useLoaded(withPeople ? getFarmReport : skip);
  const failed: LoadName[] = [];
  if (recovery.error) failed.push('recovery');
  if (board.error) failed.push('cases');
  if (report.error) failed.push('farms');
  if (floods.error) failed.push('floods');
  const reload = () => {
    recovery.reload();
    board.reload();
    report.reload();
    floods.reload();
  };
  return {
    rows: attention({ recovery: recovery.data, board: board.data, report: report.data, floods: floods.data }, my),
    waiting: waitingFarms(board.data),
    noOutlook: floods.data?.unknown ?? [],
    failed,
    checkedAt: recovery.data?.checked_at ?? null,
    ready: !recovery.loading && !board.loading && !report.loading && !floods.loading,
    reload,
  };
}
