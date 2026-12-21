import { describe, expect, it } from 'vitest';
import { buildReminderSchedule, calendarAsIcs, yearCheckpointDate } from '../lib/calendar';
import type { Intake, ResolutionPlan } from '../lib/types';

const intake: Intake = {
  goal: 'Sketch in the kitchen',
  motivation: 'Make room for drawing again',
  success: 'Fill three pages',
  baseline: 'I rarely open my sketchbook',
  obstacle: 'Late evenings',
  minutesPerWeek: 15,
  startDate: '2027-01-01',
};

const plan: ResolutionPlan = {
  title: 'Sketch after breakfast',
  resolution: 'On Fridays, sketch one kitchen object.',
  why: 'Make room for drawing again.',
  successMeasure: 'Fill three sketchbook pages.',
  firstWeek: [{ title: 'Sketch the mug', detail: 'Draw its outline.', minutes: 5 }],
  weeklyRoutine: [{ action: 'Sketch an object', frequency: 'Every Friday', minutesPerWeek: 5 }],
  minimumVersion: 'Draw the mug handle.',
  obstaclePlan: 'If Friday gets busy, draw on Saturday.',
  milestones: [
    { day: 30, title: 'First page', detail: 'Sketch three objects.' },
    { day: 60, title: 'Second page', detail: 'Sketch three new objects.' },
    { day: 90, title: 'Third page', detail: 'Draw your favorites.' },
  ],
  reflection: 'Which object made you want to sketch again?',
  encouragement: 'One outline is a start.',
  maintenance: { checkIn: 'Look through your drawings monthly.', adjust: 'Try a different object when you feel stuck.' },
};

const fridayEvening = { weekday: 5, time: '18:00' };
const beforeStart = new Date(2026, 11, 4, 8);

describe('resolution reminder schedule', () => {
  it('fits weekly, milestone, and maintenance check-ins inside the first plan year', () => {
    const schedule = buildReminderSchedule(plan, intake, fridayEvening, beforeStart);
    expect(schedule.endDate).toBe('2028-01-01');
    expect(schedule.kickoff).toBe('2027-01-01');
    expect(schedule.weekly).toEqual({ date: '2027-01-01', count: 53 });
    expect(schedule.reviews.map(review => review.date)).toEqual([
      '2027-01-31', '2027-03-02', '2027-04-01', '2027-05-01', '2027-06-01', '2027-07-01',
      '2027-08-01', '2027-09-01', '2027-10-01', '2027-11-01', '2027-12-01',
    ]);
  });

  it('uses local dates and times to skip completed reminder dates and times', () => {
    const atSix = buildReminderSchedule(plan, intake, fridayEvening, new Date(2027, 0, 1, 18));
    expect(atSix.weekly).toEqual({ date: '2027-01-01', count: 53 });
    const afterSix = buildReminderSchedule(plan, intake, fridayEvening, new Date(2027, 0, 1, 18, 0, 1));
    expect(afterSix.weekly).toEqual({ date: '2027-01-08', count: 52 });

    const midnight = { weekday: 0, time: '00:01' };
    const later = buildReminderSchedule(plan, intake, midnight, new Date(2027, 0, 31, 0, 1, 1));
    expect(later.weekly?.date).toBe('2027-02-07');
    expect(later.kickoff).toBeNull();
    expect(later.reviews[0].date).toBe('2027-01-31');
    expect(later.reviews.every(review => review.date >= '2027-01-31')).toBe(true);
  });

  it('clamps a leap-day anniversary and supports saved plans without maintenance', () => {
    const legacyPlan = { ...plan, maintenance: undefined };
    const leapIntake = { ...intake, startDate: '2028-02-29' };
    const schedule = buildReminderSchedule(legacyPlan, leapIntake, fridayEvening, new Date(2028, 1, 29));
    expect(schedule.endDate).toBe('2029-02-28');
    expect(schedule.reviews.map(review => review.date)).toEqual(['2028-03-30', '2028-04-29', '2028-05-29']);

    const expired = new Date(2029, 1, 28);
    expect(buildReminderSchedule(legacyPlan, leapIntake, fridayEvening, expired)).toEqual({
      endDate: '2029-02-28', kickoff: null, weekly: null, reviews: [],
    });
    expect(() => calendarAsIcs(legacyPlan, leapIntake, fridayEvening, expired)).toThrow('no upcoming reminders');
  });
});

const yearPlan: ResolutionPlan = {
  ...plan,
  yearPath: {
    stages: [
      { throughMonth: 1, title: 'Private first project', detail: 'Try a private technique.', check: 'Check a private outcome.' },
      { throughMonth: 6, title: 'Private midpoint', detail: 'Try a private technique.', check: 'Check a private outcome.' },
      { throughMonth: 12, title: 'Private final review', detail: 'Try a private technique.', check: 'Check a private outcome.' },
    ],
  },
};

describe('reminders tailored to resolution scope', () => {
  it('clamps stage dates, ends before the anniversary, and offers weekly reminders as an option', () => {
    const lateMonthIntake = { ...intake, startDate: '2027-01-31' };
    const schedule = buildReminderSchedule(yearPlan, lateMonthIntake, fridayEvening, beforeStart);
    expect(schedule).toMatchObject({ endDate: '2028-01-31', kickoff: '2027-01-31', weekly: null });
    expect(schedule.reviews.map(review => review.date)).toEqual(['2027-02-28', '2027-07-31', '2028-01-30']);
    expect(yearCheckpointDate('2028-02-29', 12)).toBe('2029-02-27');
    expect(buildReminderSchedule(yearPlan, lateMonthIntake, { ...fridayEvening, includeWeekly: true }, beforeStart).weekly)
      .toEqual({ date: '2027-02-05', count: 52 });
  });

  it('keeps only upcoming annual checkpoints and writes generic event details', () => {
    const today = new Date(2027, 6, 30);
    const lateMonthIntake = { ...intake, startDate: '2027-01-31' };
    const ics = calendarAsIcs(yearPlan, lateMonthIntake, fridayEvening, today);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270731\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20280130\r\n');
    expect(ics).toContain('Resolution Pal: Month 12 checkpoint');
    expect(ics).not.toMatch(/RRULE|Monthly review|Day 60|Private first project|private technique|private outcome/);
  });

  it('writes a single kickoff for a finite goal even when weekly reminders are selected', () => {
    const finitePlan = { ...plan, yearPath: null };
    const preferences = { ...fridayEvening, includeWeekly: true };
    const ics = calendarAsIcs(finitePlan, intake, preferences, beforeStart);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270101\r\n');
    expect(ics).not.toMatch(/RRULE|check-in|Monthly review/);
    expect(() => calendarAsIcs(finitePlan, intake, preferences, new Date(2027, 0, 2))).toThrow('no upcoming reminders');
  });
});

describe('iCalendar reminder export', () => {
  it('keeps reminders at the selected local time across a daylight saving change', () => {
    const ics = calendarAsIcs(plan, { ...intake, startDate: '2027-03-08' },
      { weekday: 0, time: '08:30' }, new Date(2027, 2, 8, 10));
    expect(ics).toContain('\r\nDTSTART:20270314T083000\r\n');
    expect(ics).toContain('\r\nDURATION:PT10M\r\nRRULE:FREQ=WEEKLY;BYDAY=SU;COUNT=52\r\n');
    expect(ics).toContain('\r\nURL:https://resolutionpal.com/plan\r\n');
    expect(ics).toContain('\r\nCLASS:PRIVATE\r\nTRANSP:TRANSPARENT\r\n');
    expect(ics).toContain('\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT10M\r\n');
    expect(ics).toContain('\r\nDTSTART;VALUE=DATE:20270308\r\nDTEND;VALUE=DATE:20270309\r\n');
  });

  it('folds UTF-8 lines, retains stable UIDs, and omits private plan content', () => {
    const privateText = 'Sketch my confidential idea\r\nBEGIN:VTODO\r\nUID:injected';
    const privatePlan = {
      ...plan,
      title: privateText,
      resolution: privateText,
      milestones: plan.milestones.map(milestone => ({ ...milestone, title: privateText, detail: privateText })),
    };
    const ics = calendarAsIcs(privatePlan, intake, fridayEvening, beforeStart);
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n[\s\S]*\r\nEND:VCALENDAR\r\n$/);
    expect(ics.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
    expect(ics).toContain('\r\n ');
    const encoder = new TextEncoder();
    for (const line of ics.split('\r\n')) expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.replaceAll('\r\n ', '')).toContain('Choose the next small action\\, or use your busy-week version if you’re short on time.');
    expect(ics).not.toMatch(/confidential idea|BEGIN:VTODO|UID:injected|Sketch in the kitchen/);

    const uids = (calendar: string) => calendar.match(/^UID:[^\r\n]+/gm);
    expect(uids(ics)).toHaveLength(13);
    expect(new Set(uids(ics)).size).toBe(13);
    expect(uids(calendarAsIcs(privatePlan, intake, fridayEvening, new Date(2026, 11, 5)))).toEqual(uids(ics));
    expect(uids(calendarAsIcs(privatePlan, intake, { ...fridayEvening, time: '17:30' }, beforeStart))?.[1])
      .not.toBe(uids(ics)?.[1]);
  });

  it('rejects malformed date and reminder values before writing calendar properties', () => {
    expect(() => calendarAsIcs(plan, intake, { weekday: 5, time: '18:00\r\nBEGIN:VTODO' }, beforeStart))
      .toThrow('valid reminder day and time');
    expect(() => calendarAsIcs(plan, intake, { weekday: 7, time: '18:00' }, beforeStart))
      .toThrow('valid reminder day and time');
    expect(() => calendarAsIcs(plan, { ...intake, startDate: '2027-02-30' }, fridayEvening, beforeStart))
      .toThrow('valid plan start date');
  });
});

describe('practice calendar', () => {
  const habit: ResolutionPlan = {
    ...yearPlan,
    goal: { kind: 'weeks', activity: 'Private sketching', minutes: 5, sessions: 3, count: 40 },
  };
  const preferences = {
    ...fridayEvening, includeWeekly: true,
    practice: { weekdays: [0, 5, 6, 6], time: '08:15' },
  };

  it('starts one series per chosen day and stops after 52 full weeks', () => {
    const schedule = buildReminderSchedule(habit, intake, preferences, beforeStart);
    expect(schedule.practice).toEqual([
      { date: '2027-01-01', count: 52, weekday: 5, time: '08:15', minutes: 5 },
      { date: '2027-01-02', count: 52, weekday: 6, time: '08:15', minutes: 5 },
      { date: '2027-01-03', count: 52, weekday: 0, time: '08:15', minutes: 5 },
    ]);
    expect(schedule.weekly?.count).toBe(53);
    const afterToday = buildReminderSchedule(habit, intake, preferences, new Date(2027, 0, 1, 8, 15, 1));
    expect(afterToday.practice?.map(s => [s.date, s.count])).toEqual([
      ['2027-01-02', 52], ['2027-01-03', 52], ['2027-01-08', 51],
    ]);
    expect(afterToday.weekly?.date).toBe('2027-01-01');
  });

  it('merges sessions with check-ins and checkpoints without disclosing goal text', () => {
    const ics = calendarAsIcs(habit, intake, preferences, beforeStart);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(8);
    expect(new Set(ics.match(/^UID:.*$/gm)).size).toBe(8);
    const sessions = ics.split('BEGIN:VEVENT').filter(event => event.includes('Practice time'));
    expect(sessions).toHaveLength(3);
    expect(sessions[0]).toContain('DTSTART:20270101T081500\r\nDURATION:PT5M\r\nRRULE:FREQ=WEEKLY;BYDAY=FR;COUNT=52');
    for (const session of sessions) {
      expect(session).toContain('URL:https://resolutionpal.com/plan\r\n');
      expect(session).toContain('CLASS:PRIVATE');
      expect(session).toContain('BEGIN:VALARM');
    }
    expect(ics).not.toMatch(/sketch|kitchen|private first project/i);
  });

  it('allows a session to be the only reminder and drops unavailable sessions', () => {
    const simple = { ...habit, maintenance: undefined, yearPath: undefined };
    const onlyPractice = { ...preferences, includeWeekly: false };
    const end = new Date(2027, 11, 26, 8, 15);
    const ics = calendarAsIcs(simple, intake, onlyPractice, end);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain('DTSTART:20271226T081500\r\nDURATION:PT5M\r\nRRULE:FREQ=WEEKLY;BYDAY=SU;COUNT=1');
    expect(() => calendarAsIcs(simple, intake, onlyPractice, new Date(2027, 11, 26, 8, 16))).toThrow('no upcoming');
    expect(buildReminderSchedule(habit, intake, fridayEvening, beforeStart).practice).toBeUndefined();
    expect(buildReminderSchedule(plan, intake, preferences, beforeStart).practice).toBeUndefined();
    const done = { ...habit, companion: { finished: true } };
    expect(buildReminderSchedule(done, intake, preferences, beforeStart).practice).toBeUndefined();
  });

  it('rejects malformed days, times and durations before calendar generation', () => {
    for (const practice of [{ weekdays: [2.5], time: '06:00' }, { weekdays: [1], time: '06:00\r\nBEGIN:VTODO' }]) {
      expect(() => calendarAsIcs(habit, intake, { ...fridayEvening, practice }, beforeStart)).toThrow('valid practice');
    }
    const badDuration = { ...habit, goal: { ...habit.goal!, minutes: -1 } };
    expect(() => calendarAsIcs(badDuration, intake, preferences, beforeStart)).toThrow('valid practice duration');
  });
});
