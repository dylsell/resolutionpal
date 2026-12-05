import { describe, expect, it } from 'vitest';
import { isYearProgress, updateYearProgress } from '../lib/year-progress';
import type { YearPath } from '../lib/types';

const path: YearPath = {
  stages: [
    { throughMonth: 6, title: 'Practice small repairs', detail: 'Patch a worn pocket.', check: 'Does the pocket still lie flat?' },
    { throughMonth: 12, title: 'Try a new technique', detail: 'Patch a thinner fabric.', check: 'Does the fabric still bend?' },
  ],
};

describe('year checkpoint progress', () => {
  it('changes advice in place and only advances when the observed result is met', () => {
    const retry = updateYearProgress(path, undefined, { throughMonth: 6, outcome: 'retry' });
    const adjusted = updateYearProgress(path, retry, { throughMonth: 6, outcome: 'change' });
    expect(adjusted.checkIns).toEqual([{ throughMonth: 6, outcome: 'change' }]);
    expect(updateYearProgress(path, adjusted, { throughMonth: 12, outcome: 'met' })).toEqual(adjusted);
    const advanced = updateYearProgress(path, adjusted, { throughMonth: 6, outcome: 'met' });
    const finished = updateYearProgress(path, advanced, { throughMonth: 12, outcome: 'met' });
    expect(finished.checkIns.map(entry => entry.throughMonth)).toEqual([6, 12]);
    expect(updateYearProgress(path, finished, 'undo')).toEqual(advanced);
    expect(isYearProgress(JSON.parse(JSON.stringify(finished)), path)).toBe(true);
  });

  it('rejects stored responses that skip or continue past an open stage', () => {
    expect(isYearProgress({ checkIns: [{ throughMonth: 12, outcome: 'met' }] }, path)).toBe(false);
    expect(isYearProgress({
      checkIns: [{ throughMonth: 6, outcome: 'retry' }, { throughMonth: 12, outcome: 'met' }],
    }, path)).toBe(false);
    expect(isYearProgress({ checkIns: [] }, null)).toBe(false);
  });
});
