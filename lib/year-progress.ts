import type { YearCheckInOutcome, YearPath, YearProgress } from './types';

export function isYearProgress(value: unknown, path: YearPath | null | undefined): value is YearProgress {
  if (!path || !value || typeof value !== 'object' || !('checkIns' in value)) return false;
  const { checkIns } = value;
  return Array.isArray(checkIns) && checkIns.length <= path.stages.length
    && checkIns.every((entry, index) => entry
      && entry.throughMonth === path.stages[index].throughMonth
      && (entry.outcome === 'met' || (index === checkIns.length - 1
        && (entry.outcome === 'retry' || entry.outcome === 'change'))));
}

export function updateYearProgress(
  path: YearPath,
  progress: YearProgress | undefined,
  change: { throughMonth: number; outcome: YearCheckInOutcome } | 'undo',
): YearProgress {
  const checkIns = progress?.checkIns ?? [];
  if (change === 'undo') return { checkIns: checkIns.slice(0, -1) };
  const last = checkIns.at(-1);
  const openIndex = last && last.outcome !== 'met' ? checkIns.length - 1 : checkIns.length;
  if (path.stages[openIndex]?.throughMonth !== change.throughMonth) return { checkIns };
  return { checkIns: [...checkIns.slice(0, openIndex), change] };
}
