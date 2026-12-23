import { describe, expect, it } from 'vitest';
import { advanceClock, clockText, sessionInfo, type Clock } from '../lib/session';
import type { ResolutionPlan } from '../lib/types';

const idle: Clock = { elapsedMs: 0, runningSince: null };
const minute = 60_000;

describe('focus sessions', () => {
  it('uses wall time, preserving sub-second time over pauses and skipped ticks', () => {
    const start = advanceClock(idle, 100, minute, 'toggle');
    const tick = advanceClock(start, 330, minute, 'tick');
    const pause = advanceClock(tick, 682, minute, 'toggle');
    expect(pause).toEqual({ elapsedMs: 582, runningSince: null });
    expect(advanceClock(pause, 3000, minute, 'tick')).toEqual(pause);
    const resume = advanceClock(pause, 10_000, minute, 'toggle');
    expect(advanceClock(resume, 20_000, minute, 'tick').elapsedMs).toBe(10_582);
    const expired = advanceClock(resume, 1_000_000, minute, 'tick');
    expect(expired).toEqual({ elapsedMs: minute, runningSince: null });
    expect(advanceClock(expired, 1_000_050, minute, 'toggle').elapsedMs).toBe(0);
  });

  it('does not start when paused for a mode switch, and holds elapsed time if the clock rolls back', () => {
    expect(advanceClock(idle, 100, minute, 'pause')).toBe(idle);
    const start = advanceClock(idle, 1000, minute, 'toggle');
    const tick = advanceClock(start, 5000, minute, 'tick');
    expect(advanceClock(tick, 2000, minute, 'tick')).toEqual(tick);
    expect(advanceClock(tick, 6000, minute, 'pause')).toEqual({ elapsedMs: 5000, runningSince: null });
  });

  it('displays complete seconds and supports long sessions', () => {
    expect(clockText(1)).toBe('00:01');
    expect(clockText(60 * minute)).toBe('01:00:00');
    expect(clockText(-30)).toBe('00:00');
  });

  const plan = {
    firstWeek: [
      { title: 'Find a book', kind: 'acquire', minutes: 3, detail: 'Pick a book.' },
      { title: 'Read', kind: 'practice', minutes: 8, detail: 'Open the first page.' },
      { title: 'Read again', kind: 'practice', minutes: 5, detail: 'Turn the page.' },
    ],
    firstSession: {
      steps: ['Open the book', 'Read the first page'],
      doneWhen: 'Time is up.',
      adjustIf: { signal: 'Too long?', change: 'Just the first line.' },
    },
    weeklyRoutine: [{ action: 'Read', frequency: 'After lunch', minutesPerWeek: 30 }],
    goal: { kind: 'weeks', count: 44, sessions: 3, minutes: 10, activity: 'Read' },
  } satisfies Parameters<typeof sessionInfo>[0];

  it('separates preparation, a first walkthrough, and recurring sessions from a full day', () => {
    expect(sessionInfo(plan, 0)).toMatchObject({ minutes: 3, guide: undefined, dayMinutes: undefined });
    expect(sessionInfo(plan, 1)).toMatchObject({ minutes: 8, guide: plan.firstSession, dayMinutes: 10 });
    expect(sessionInfo(plan, 2).guide).toBeUndefined();
    expect(sessionInfo(plan, -1)).toMatchObject({ minutes: 10, guide: undefined, dayMinutes: 10 });
  });

  it('uses a session length instead of the entire weekly budget for cumulative goals', () => {
    const goal: ResolutionPlan['goal'] = { kind: 'total', unit: 'books', count: 4 };
    const weeklyRoutine = [{ ...plan.weeklyRoutine[0], minutesPerSession: 15 }];
    expect(sessionInfo({ ...plan, goal, weeklyRoutine }, -1)).toMatchObject({
      minutes: 15,
      dayMinutes: undefined,
    });
    expect(sessionInfo({ ...plan, goal }, -1).minutes).toBe(8);
  });
});
