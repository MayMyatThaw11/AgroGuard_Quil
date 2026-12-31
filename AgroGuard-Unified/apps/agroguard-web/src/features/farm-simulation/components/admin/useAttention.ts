import { getFarmReport, getIncidents, getRecovery } from '../../lib/api.ts';
import { attention, waitingFarms, type LoadName } from './attention.ts';
import { useLoaded } from './adminHooks.ts';

const skip = async () => null;

export function useAttention(my: boolean, withPeople: boolean) {
  const recovery = useLoaded(getRecovery);
  const board = useLoaded(getIncidents);
  const report = useLoaded(withPeople ? getFarmReport : skip);
  const failed: LoadName[] = [];
  if (recovery.error) failed.push('recovery');
  if (board.error) failed.push('cases');
  if (report.error) failed.push('farms');
  const reload = () => {
    recovery.reload();
    board.reload();
    report.reload();
  };
  return {
    rows: attention({ recovery: recovery.data, board: board.data, report: report.data }, my),
    waiting: waitingFarms(board.data),
    failed,
    checkedAt: recovery.data?.checked_at ?? null,
    ready: !recovery.loading && !board.loading && !report.loading,
    reload,
  };
}
