export type ReadingState = 'missing' | 'stale' | 'check' | 'current';

export function readingState(hasReading: boolean, sensor: { status: string; issues: readonly string[] } | null | undefined): ReadingState {
  if (!hasReading) return 'missing';
  if (sensor?.issues.some((issue) => issue.startsWith('stale'))) return 'stale';
  return sensor?.status === 'ok' ? 'current' : 'check';
}
