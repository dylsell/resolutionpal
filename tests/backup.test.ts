import { describe, expect, it } from 'vitest';
import { MAX_BACKUP_BYTES, createBackup, parseBackup } from '../lib/backup';
import { buildQuickPlan, quickActivities, type QuickInput } from '../lib/quick-plan';
import type { ResolutionPlan } from '../lib/types';

const startDate = '2027-01-01';
const quick: QuickInput = {
  activity: 'Read for pleasure',
  days: 3,
  weekdays: [1, 3, 5],
  minutes: 10,
  weeks: 30,
  startDate,
  cue: 'After dinner',
  reason: 'I miss good stories.',
  tiny: 'Read one line.',
  obstacle: 'Too little time',
};
const { plan, intake } = buildQuickPlan(quick);
const progress: ResolutionPlan = {
  ...plan,
  firstWeekProgress: { completed: [0], firstPracticeOn: startDate, firstStepOn: startDate },
  lastSessionDay: '2027-01-09',
  yearProgress: { checkIns: [{ throughMonth: 1, outcome: 'retry' }] },
  companion: {
    accepted: true,
    pin: 'book',
    tallies: [
      { week: 0, amount: 2, sessions: 2, minutes: 5 },
      { week: 1, amount: 1 },
    ],
    weeks: [
      { day: startDate, outcome: 'full' },
      { day: '2027-01-09', outcome: 'full', viaMeter: true },
    ],
  },
};

const raw = createBackup({ plan: progress, intake, quick });

describe('private plan backups', () => {
  it('round-trips custom settings, pins, frozen weeks and progress without the interview or any draft', () => {
    const journey = {
      plan: progress,
      intake,
      quick,
      workshop: { turns: [{ answer: 'quiz transcript' }] },
      quickDraft: { activity: 'another plan' },
      answers: { private: 'secret' },
    };
    const file = createBackup(journey);
    expect(file).not.toMatch(/quiz transcript|another plan|secret/);
    expect(parseBackup(file)).toMatchObject({ plan: progress, intake, quick });
  });

  it('round-trips the full catalog with long fields and custom activities', () => {
    for (const activity of [...quickActivities.flat().map(({ label }) => label), 'A'.repeat(46)]) {
      const settings = {
        ...quick,
        activity,
        cue: 'B'.repeat(60),
        tiny: 'C'.repeat(140),
        reason: 'D'.repeat(180),
      };
      const snapshot = { ...buildQuickPlan(settings), quick: settings };
      expect(parseBackup(createBackup(snapshot))).toMatchObject(snapshot);
    }
  });

  it('supports generated schedules, resources, and missing older step fields', () => {
    const generated = {
      ...plan,
      weeklyRoutine: [{ ...plan.weeklyRoutine[0], sessionsPerWeek: 3, minutesPerSession: 10 }],
      resourceBrief: {
        title: 'Find a book',
        purpose: 'Read tonight',
        query: 'Library catalog',
        scope: 'nearby' as const,
      },
      chosenResource: { title: 'Library', sourceUrl: 'https://example.org/catalog' },
    };
    const snapshot = {
      plan: generated,
      intake: { ...intake, baseline: '', motivation: '', success: '', obstacle: '' },
    };
    expect(parseBackup(createBackup(snapshot))).toMatchObject(snapshot);
    const older = {
      ...plan,
      firstSession: undefined,
      goal: undefined,
      yearPath: undefined,
      companion: undefined,
      firstWeek: [{ title: 'Open the book', detail: 'Start with chapter one.', minutes: 5 }],
      milestones: [{ day: 30 as const, title: 'Read', detail: 'Finish chapter one.' }],
    };
    expect(parseBackup(createBackup({ plan: older, intake })).plan).toEqual(older);
  });

  it('rejects invalid, oversized and unrelated data', () => {
    for (const file of [
      'bad file',
      'null',
      '{}',
      raw + ' '.repeat(MAX_BACKUP_BYTES),
      raw.replace('"version":1', '"version":2'),
      raw.replace('"version":1', '"version":1,"answers":{}'),
      raw.replace('"version":1', '"version":1,"__proto__":{}'),
    ])
      expect(() => parseBackup(file)).toThrow();
  });

  it('checks links, nested properties, dates, tallies, settings and progress before restore', () => {
    const snapshot = parseBackup(raw);
    for (const changed of [
      ...[
        'javascript:alert(1)',
        'data:text/plain,test',
        'http://example.org',
        'https://user@example.org',
        'https://localhost',
        'https://example.org\n/abc',
        'https://example.org:8443',
      ].map((sourceUrl) => ({ chosenResource: { title: 'Book', sourceUrl } })),
      { chosenResource: { title: 'Book', sourceUrl: 'https://example.org', sourceNote: {} } },
      { goal: { ...plan.goal, minutes: 500 } },
      { firstSession: { ...plan.firstSession, steps: ['only one'] } },
      { firstWeek: [{ ...plan.firstWeek[0], imageUrl: 'unrelated' }] },
      { weeklyRoutine: [{ ...plan.weeklyRoutine[0], sessionsPerWeek: 3, minutesPerSession: 42 }] },
      { firstWeekProgress: { completed: [0, 0] } },
      { firstWeekProgress: { completed: [1] } },
      { lastSessionDay: '2027-02-29' },
      { companion: { accepted: false } },
      { companion: { tallies: [{ week: 1, amount: 8 }] } },
      { companion: { tallies: [{ week: 1, amount: 2, sessions: 3 }] } },
      {
        companion: {
          weeks: [
            { day: startDate, outcome: 'full' },
            { day: '2027-01-02', outcome: 'little' },
          ],
        },
      },
      { yearPath: { stages: plan.yearPath!.stages.slice(0, -1) } },
      { yearProgress: { checkIns: [{ throughMonth: 12, outcome: 'met' }] } },
    ]) {
      expect(() => parseBackup(JSON.stringify({ ...snapshot, plan: { ...progress, ...changed } }))).toThrow();
    }
    for (const change of [
      { weekdays: [1, 1, 5] },
      { weeks: 20 },
      { tiny: 123 },
      { minutes: 20 },
      { startDate: '2028-01-01' },
    ])
      expect(() => parseBackup(JSON.stringify({ ...snapshot, quick: { ...quick, ...change } }))).toThrow();
  });
});
