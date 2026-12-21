import { describe, expect, it } from 'vitest';
import { planAsAgentHandoff } from '../lib/agent-handoff';
import { planAsText } from '../lib/export';
import type { Intake, ResolutionPlan } from '../lib/types';

const intake: Intake = {
  goal: 'Sketch in the kitchen',
  motivation: 'Make a little room for drawing again',
  success: 'Fill three sketchbook pages',
  baseline: 'I have a sketchbook but rarely open it',
  obstacle: 'Late evenings',
  minutesPerWeek: 15,
  startDate: '2027-01-01',
};

const savedPlan: ResolutionPlan = {
  title: 'Sketch after breakfast',
  resolution: 'On Saturdays after breakfast, sketch one kitchen object.',
  why: 'Make room for drawing again.',
  successMeasure: 'Fill three pages in my sketchbook.',
  firstWeek: [
    { title: 'Set out the sketchbook', detail: 'Leave it by the breakfast table.', minutes: 2 },
    { title: 'Sketch the mug', detail: 'Draw its outline after breakfast.', minutes: 5 },
    { title: 'Date the drawing', detail: 'Write the date under the sketch.', minutes: 1 },
  ],
  weeklyRoutine: [{ action: 'Sketch a kitchen object', frequency: 'After Saturday breakfast', minutesPerWeek: 5 }],
  minimumVersion: 'Draw the handle of a mug.',
  obstaclePlan: 'If I miss Saturday, draw one outline after Sunday breakfast.',
  milestones: [
    { day: 30, title: 'First page', detail: 'Sketch three objects.' },
    { day: 60, title: 'Second page', detail: 'Sketch three new objects.' },
    { day: 90, title: 'Third page', detail: 'Fill one page with favorite objects.' },
  ],
  reflection: 'Which object made me want to sketch again?',
  encouragement: 'One outline is a start.',
};

describe('copied resolution plan', () => {
  it('includes the ongoing check-in and adjustment after the first 90 days', () => {
    const checkIn = 'On the first Saturday of each month, look through my sketches after breakfast.';
    const adjust = 'Keep the cue if it works. If mornings get busier, try one mug outline instead.';
    const text = planAsText({ ...savedPlan, maintenance: { checkIn, adjust } }, intake);
    expect(text).toContain(`AFTER DAY 90\nWhen to check in\n${checkIn}\n\nWhat to do next\n${adjust}`);
    expect(text.indexOf('AFTER DAY 90')).toBeGreaterThan(text.indexOf('Day 90'));
  });

  it('copies plans saved before maintenance was added without an empty section', () => {
    const text = planAsText(savedPlan, intake);
    expect(text).toContain('Sketch the mug (5 min)');
    expect(text).toContain('HOW TO GET BACK ON TRACK');
    expect(text).not.toContain('AFTER DAY 90');
  });
});

describe('agent handoff', () => {
  const preferences = { weekday: 6, time: '09:30' };

  it('includes the chosen schedule and gives the agent enough context to coach a check-in', () => {
    const plan = {
      ...savedPlan,
      maintenance: { checkIn: 'Look through my sketches once a month.', adjust: 'Try a shorter sketch on busy days.' },
    };
    const handoff = planAsAgentHandoff(plan, intake, preferences, new Date(2026, 11, 4, 10));

    expect(handoff).toContain('Confirm the service, time zone, and proposed times with me');
    expect(handoff).toContain('Check whether I imported the Resolution Pal calendar');
    expect(handoff).toContain('before **2028-01-01**');
    expect(handoff).toContain('**2027-01-02** at **09:30** local time for **52 weekly check-ins**');
    expect(handoff).toContain('**2027-05-01** · Resolution Pal: Monthly review');
    expect(handoff).toContain(plan.successMeasure);
    expect(handoff).toContain(plan.minimumVersion);
  });

  it('carries the chosen resource and tailored tips into the handoff', () => {
    const plan = {
      ...savedPlan,
      chosenResource: { title: 'Saturday Sketch Room', sourceUrl: 'https://example.com/sketch' },
      practiceGuide: [
        { title: 'Start with the shadow', detail: 'Trace only the shadow under the mug.' },
        { title: 'Use a soft pencil', detail: 'Keep the lines light until the shape feels right.' },
      ],
    };
    const handoff = planAsAgentHandoff(plan, intake, preferences, new Date(2026, 11, 4, 10));
    expect(handoff).toContain('MY FIRST STEP RESOURCE\nSaturday Sketch Room\nhttps://example.com/sketch');
    expect(handoff).toContain('MAKE IT YOURS\nStart with the shadow\nTrace only the shadow under the mug.');
  });

  it('includes only the upcoming practice series, independently of weekly check-ins', () => {
    const habit: ResolutionPlan = {
      ...savedPlan,
      goal: { kind: 'weeks', activity: 'Sketch', sessions: 2, minutes: 5, count: 40 },
    };
    const prefs = { ...preferences, includeWeekly: false, practice: { weekdays: [5, 6], time: '07:30' } };
    const handoff = planAsAgentHandoff(habit, intake, prefs, new Date(2027, 0, 1, 8));
    expect(handoff).toContain('**5 min** for practice starting **2027-01-02** at **07:30**');
    expect(handoff).toContain('**52 sessions** including the first one');
    expect(handoff).toContain('**2027-01-08** at **07:30**');
    expect(handoff).toContain('**51 sessions** including the first one');
    expect(handoff).not.toContain('weekly check-ins');
    const last = planAsAgentHandoff(habit, intake, prefs, new Date(2027, 11, 24, 8));
    expect(last).toContain('**2027-12-25** at **07:30** local time. One session only.');
    expect(last).not.toContain('Repeat weekly');
  });

  it('still includes an expired saved plan and keeps Markdown in plan text within the reference block', () => {
    const plan = { ...savedPlan, reflection: 'Which object made me want to sketch again?\n\n~~~\n\nTry it again.' };
    const handoff = planAsAgentHandoff(plan, intake, preferences, new Date(2028, 0, 1, 10));

    expect(handoff).toContain('no future weekly check-ins');
    expect(handoff).not.toContain('prompt me to do the first task');
    expect(handoff).toContain('## My plan\n\n~~~~\n');
    expect(handoff).toContain(plan.reflection);
    expect(handoff.endsWith('\n~~~~\n')).toBe(true);
  });
});

it('puts the walkthrough inside the first real practice in the copied and agent plans', () => {
  const plan = {
    ...savedPlan,
    firstWeek: [
      { title: 'Put paper by the kettle', detail: 'Have it ready.', minutes: 2, kind: 'prepare' as const },
      { title: 'Sketch the mug handle', detail: 'Keep the sketch small.', minutes: 5, kind: 'practice' as const },
    ],
    firstSession: {
      steps: ['Draw the opening as a small oval.', 'Wrap a larger curved line around the oval.'],
      doneWhen: 'The handle has a closed outer edge and an opening.',
      adjustIf: { signal: 'The two curves touch.', change: 'Erase the outer curve and redraw it a little wider.' },
    },
  };
  const expected = [
    '2. Sketch the mug handle (5 min)',
    'Keep the sketch small.',
    'HOW TO DO THIS SESSION',
    '   1. Draw the opening as a small oval.',
    '   2. Wrap a larger curved line around the oval.',
    'DONE WHEN',
    'The handle has a closed outer edge and an opening.',
    'IF YOU GET STUCK',
    'The two curves touch. Erase the outer curve and redraw it a little wider.',
  ].join('\n');
  expect(planAsText(plan, intake)).toContain(expected);
  expect(planAsAgentHandoff(plan, intake, { weekday: 0, time: '17:00' })).toContain(expected);
});

describe('exports tailored to resolution scope', () => {
  const now = new Date(2026, 11, 4);
  const preferences = { weekday: 6, time: '09:30' };

  it('puts the full annual roadmap in the plan and the same checkpoint dates in the handoff', () => {
    const annualPlan: ResolutionPlan = {
      ...savedPlan,
      yearPath: {
        stages: [
          { throughMonth: 2, title: 'First tool study', detail: 'Sketch the whisk.', check: 'Choose what detail to practice next.' },
          { throughMonth: 6, title: 'Draw from memory', detail: 'Sketch a favorite tool.', check: 'Notice what you remember.' },
          { throughMonth: 12, title: 'Keep six sketches', detail: 'Put six finished sketches in a folder.', check: 'Count the finished sketches.' },
        ],
      },
    };
    const copy = planAsText(annualPlan, intake);
    expect(copy).toContain('MY PLAN YEAR\nMonths 1–2\nFirst tool study\nSketch the whisk.\nCheck in on March 1, 2027\nChoose what detail to practice next.');
    expect(copy).toContain('Months 7–12\nKeep six sketches\nPut six finished sketches in a folder.\nCheck in on December 31, 2027\nCount the finished sketches.');
    expect(copy).not.toContain('MY FIRST 90 DAYS');

    const handoff = planAsAgentHandoff(annualPlan, intake, preferences, now);
    expect(handoff).toContain(copy);
    expect(handoff).toContain('**2027-03-01** · Resolution Pal: Month 2 checkpoint');
    expect(handoff).toContain('**2027-12-31** · Resolution Pal: Month 12 checkpoint');
    expect(handoff).not.toContain('weekly check-ins');
    expect(planAsAgentHandoff(annualPlan, intake, { ...preferences, includeWeekly: true }, now))
      .toContain('**52 weekly check-ins**');
  });

  it('keeps a finite plan focused on its finish with a one-time kickoff or follow-up', () => {
    const finitePlan = { ...savedPlan, yearPath: null };
    const copy = planAsText(finitePlan, intake);
    expect(copy).toContain('HOW TO FINISH');
    expect(copy).not.toMatch(/MY FIRST 90 DAYS|AFTER DAY 90|MY WEEKLY RHYTHM/);
    const handoff = planAsAgentHandoff(finitePlan, intake, preferences, now);
    expect(handoff).toContain('**2027-01-01**, prompt me to do the first task.');
    expect(handoff).toContain('ask whether I want one follow-up');
    expect(handoff).not.toMatch(/weekly check-ins|Each week|Day 30|Monthly review/);
    expect(planAsAgentHandoff(finitePlan, intake, preferences, new Date(2027, 0, 2)))
      .toContain('Ask me whether a one-time check-in would help me finish.');
  });
});
