import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QUIZ_PREVIEW_STEP, QUIZ_QUESTION_COUNT } from '../lib/quiz';
import type { ResolutionPlan } from '../lib/types';

const plan: ResolutionPlan = {
  title: 'Read a little every week', resolution: 'Make reading a regular part of my life', why: 'I miss good stories', successMeasure: 'Read three books',
  firstWeek: [{ title: 'Choose', detail: 'Pick one book', minutes: 5 }, { title: 'Prepare', detail: 'Put it by my chair', minutes: 5 }, { title: 'Read', detail: 'Try ten minutes', minutes: 10 }],
  weeklyRoutine: [{ action: 'Read', frequency: 'Twice a week', minutesPerWeek: 20 }], minimumVersion: 'One page counts', obstaclePlan: 'Leave my phone in another room',
  milestones: [{ day: 30, title: 'Begin', detail: 'Find a rhythm' }, { day: 60, title: 'Continue', detail: 'Keep reading' }, { day: 90, title: 'Reflect', detail: 'Notice what worked' }],
  reflection: 'What helped me start?', encouragement: 'A little counts',
};

beforeEach(() => { vi.resetModules(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('saved journey survives unavailable browser persistence', () => {
  it('keeps the resolution if a stored check-in does not match its roadmap', async () => {
    const { newJourney, readJourney } = await import('../lib/journey');
    const annual = {
      ...plan,
      yearPath: { stages: [
        { throughMonth: 6, title: 'Find a reading rhythm', detail: 'Read over tea.', check: 'Do I want to come back?' },
        { throughMonth: 12, title: 'Choose the next book', detail: 'Try a short story.', check: 'What did I keep reading?' },
      ] },
    };
    const saved = { ...newJourney(), plan: { ...annual, yearProgress: { checkIns: [{ throughMonth: 12, outcome: 'met' }] } } };
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify(saved) } });

    expect(readJourney()?.plan).toEqual(annual);
  });

  it('keeps the generated plan across route remount reads when a larger write exceeds quota after a draft saved', async () => {
    let disk: string | null = null;
    let full = false;
    vi.stubGlobal('window', { localStorage: {
      getItem: () => disk,
      setItem: (_key: string, value: string) => { if (full) throw new DOMException('Storage full', 'QuotaExceededError'); disk = value; },
    } });
    const { newJourney, persistJourney, readJourney } = await import('../lib/journey');
    const draft = { ...newJourney(), updatedAt: '2026-11-01T12:00:00.000Z', step: 6 };
    expect(persistJourney(draft)).toBe(true);
    full = true;
    // Same-millisecond writes must also work: a timestamp comparison alone cannot detect this newer state.
    const finished = { ...draft, plan };
    expect(persistJourney(finished)).toBe(false);
    expect(JSON.parse(disk!).plan).toBeNull();
    expect(readJourney()?.plan).toEqual(plan); // /start unmounts; /plan reads the journey again.
    expect(readJourney()?.plan).toEqual(plan); // Further route navigation still retains the result.
    full = false;
    expect(persistJourney(readJourney()!)).toBe(true);
    expect(JSON.parse(disk!).plan).toEqual(plan);
  });

  it('accepts a newer successfully saved journey from another tab when this tab has no pending failed write', async () => {
    let disk: string | null = null;
    vi.stubGlobal('window', { localStorage: { getItem: () => disk, setItem: (_key: string, value: string) => { disk = value; } } });
    const { newJourney, persistJourney, readJourney } = await import('../lib/journey');
    const earlier = { ...newJourney(), updatedAt: '2026-11-01T12:00:00.000Z' };
    persistJourney(earlier);
    const newer = { ...earlier, updatedAt: '2026-11-01T12:01:00.000Z', plan };
    disk = JSON.stringify(newer);
    expect(readJourney()?.plan).toEqual(plan);
  });
});

describe('adaptive quiz drafts', () => {
  const answeredTurns = (count: number) => Array.from({ length: count }, (_, index) => ({
    question: `Question ${index + 1}?`,
    options: ['First choice', 'Second choice'],
    answer: 'First choice',
  }));

  const shortPreview = {
    readyAfter: 4,
    preview: {
      direction: 'Make one moving sculpture every quarter',
      firstMove: 'Build the smallest cardboard linkage you can turn by hand.',
      reason: 'You enjoy seeing an idea move and want to reuse what you own.',
    },
    turns: [...answeredTurns(4), { question: 'What makes a build more fun?', options: ['Showing it', 'Solving it'] }],
  };

  it.each([QUIZ_PREVIEW_STEP, QUIZ_QUESTION_COUNT])('restores a four-answer plan preview at step %s', async step => {
    const { newJourney, readJourney } = await import('../lib/journey');
    const draft = {
      ...newJourney(),
      adaptive: {
        ...shortPreview, step, minutesPerWeek: 30,
        startDate: step === QUIZ_QUESTION_COUNT ? '2027-01-01' : null,
      },
    };
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify(draft) } });

    expect(readJourney()?.adaptive).toEqual(draft.adaptive);
  });

  it('restores the named lookup with the preview', async () => {
    const { newJourney, readJourney } = await import('../lib/journey');
    const draft = {
      ...newJourney(),
      adaptive: {
        ...shortPreview, step: QUIZ_PREVIEW_STEP, minutesPerWeek: null, startDate: null,
        preview: {
          direction: 'Get into the habit of reading after dinner.',
          firstMove: 'Find a sample of “All Systems Red” by Martha Wells.',
          reason: 'You like short, wry science fiction.',
          startWith: 'lookup',
          lookupTitle: 'All Systems Red by Martha Wells',
        },
      },
    };
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify(draft) } });

    expect(readJourney()?.adaptive?.preview).toEqual(draft.adaptive.preview);
  });

  it('rejects a ready marker from a different answer branch while keeping the plan', async () => {
    const { newJourney, readJourney } = await import('../lib/journey');
    const saved = {
      ...newJourney(), plan,
      adaptive: { ...shortPreview, readyAfter: 5, step: QUIZ_PREVIEW_STEP, minutesPerWeek: null, startDate: null },
    };
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify(saved) } });

    expect(readJourney()?.adaptive).toBeUndefined();
    expect(readJourney()?.plan).toEqual(plan);
  });

  it.each([
    { step: 6, minutesPerWeek: null, startDate: null, finished: false },
    { step: 7, minutesPerWeek: 30, startDate: null, finished: false },
    { step: 8, minutesPerWeek: 30, startDate: '2027-01-01', finished: true },
  ])('resumes an older quiz from the last saved answer at step $step', async ({ step, minutesPerWeek, startDate, finished }) => {
    const { newJourney, readJourney } = await import('../lib/journey');
    const turns = answeredTurns(6);
    const legacy = {
      ...newJourney(),
      adaptive: { step, turns, minutesPerWeek, startDate },
      plan: finished ? plan : null,
    };
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify(legacy) } });

    const resumed = readJourney();
    expect(resumed?.adaptive).toEqual({ step: 5, turns, minutesPerWeek, startDate });
    expect(resumed?.plan).toEqual(legacy.plan);
    expect(resumed?.intake).toEqual(legacy.intake);
  });

  it('keeps the confirmed project choice while changing a finished plan’s start date', async () => {
    const { newJourney, readJourney } = await import('../lib/journey');
    const saved = {
      ...newJourney(),
      plan,
      adaptive: {
        step: 11,
        turns: answeredTurns(10),
        minutesPerWeek: 60,
        startDate: null,
        resolvedPlanClarification: { question: 'What do you want to read?', answer: 'Short mystery stories' },
      },
    };
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify(saved) } });

    expect(readJourney()?.adaptive).toEqual(saved.adaptive);
    expect(readJourney()?.plan).toEqual(plan);
  });

  it('does not attach a resolved plan choice to an incomplete interview', async () => {
    const { newJourney, readJourney } = await import('../lib/journey');
    const saved = {
      ...newJourney(),
      plan,
      adaptive: {
        step: 1,
        turns: answeredTurns(2),
        minutesPerWeek: null,
        startDate: null,
        resolvedPlanClarification: { question: 'What do you want to read?', answer: 'Short mystery stories' },
      },
    };
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify(saved) } });

    expect(readJourney()?.adaptive).toBeUndefined();
    expect(readJourney()?.plan).toEqual(plan);
  });

  it('keeps a longer quiz at the same unanswered question on reload', async () => {
    const { newJourney, readJourney } = await import('../lib/journey');
    const draft = {
      ...newJourney(),
      adaptive: {
        step: 8,
        turns: [...answeredTurns(8), { question: 'What might get in the way?', options: ['A busy week', 'Low energy'] }],
        minutesPerWeek: null,
        startDate: null,
      },
    };
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify(draft) } });

    expect(readJourney()?.adaptive).toEqual(draft.adaptive);
  });

  it('restores a written response while its next question is still pending', async () => {
    const { newJourney, readJourney } = await import('../lib/journey');
    const turns = answeredTurns(9);
    const answer = 'I only have the school pickup window, and I wait in my car for twenty minutes before the doors open.';
    const draft = {
      ...newJourney(),
      adaptive: {
        step: 8,
        turns: [...turns.slice(0, 8), { ...turns[8], answer, source: 'written' }],
        minutesPerWeek: null,
        startDate: null,
      },
    };
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify(draft) } });

    expect(readJourney()?.adaptive).toEqual(draft.adaptive);
  });

  it.each([
    { index: 2, answer: 'Written response on a tap-only turn', source: 'written' },
    { index: 1, answer: 'Extra text without a source marker', source: undefined },
    { index: 1, answer: 'One line\nAnother line', source: 'written' },
    { index: 1, answer: ' '.repeat(4), source: 'written' },
  ])('keeps the finished plan even if edited quiz storage has an invalid written response ($index, $answer)', async ({ index, answer, source }) => {
    const { newJourney, readJourney } = await import('../lib/journey');
    const turns = answeredTurns(3);
    const draft = {
      ...newJourney(),
      plan,
      adaptive: {
        step: 2,
        turns: turns.map((turn, i) => i === index ? { ...turn, answer, source } : turn),
        minutesPerWeek: null,
        startDate: null,
      },
    };
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify(draft) } });

    expect(readJourney()?.adaptive).toBeUndefined();
    expect(readJourney()?.plan).toEqual(plan);
  });
});

describe('starting over', () => {
  it('discards both the saved and in-memory draft and ignores a late save until navigation', async () => {
    const storage = new Map([['unrelated', 'keep me']]);
    vi.stubGlobal('window', { localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    } });
    const { newJourney, persistJourney, readJourney, resetJourney } = await import('../lib/journey');
    const draft = { ...newJourney(), step: 3 };
    expect(persistJourney(draft)).toBe(true);
    expect(resetJourney()).toBe(true);
    expect(persistJourney({ ...draft, plan })).toBe(false);
    expect(readJourney()).toBeNull();
    expect([...storage]).toEqual([['unrelated', 'keep me']]);

    vi.resetModules();
    const fresh = await import('../lib/journey');
    expect(fresh.readJourney()).toBeNull();
    expect(fresh.persistJourney(fresh.newJourney())).toBe(true);
  });

  it('leaves the draft usable when the browser refuses to erase a readable plan', async () => {
    const { newJourney, persistJourney, readJourney, resetJourney } = await import('../lib/journey');
    const saved = { ...newJourney(), plan };
    vi.stubGlobal('window', { localStorage: {
      getItem: () => JSON.stringify(saved),
      setItem: vi.fn(),
      removeItem: () => { throw new DOMException('Blocked', 'SecurityError'); },
    } });
    expect(resetJourney()).toBe(false);
    expect(readJourney()?.plan).toEqual(plan);
    expect(persistJourney(saved)).toBe(true);
  });
});
