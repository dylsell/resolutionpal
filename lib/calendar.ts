import { completedGoal } from './workshop';
import { localDate } from './dates';
import type { Intake, ResolutionPlan } from './types';

export type ReminderPreferences = {
  weekday: number;
  time: string;
  includeWeekly?: boolean;
  practice?: { weekdays: number[]; time: string };
};

type Recurrence = { date: string; count: number };
type ReminderSchedule = {
  endDate: string;
  kickoff: string | null;
  weekly: Recurrence | null;
  practice?: (Recurrence & { weekday: number; time: string; minutes: number })[];
  reviews: { date: string; title: string; detail: string }[];
};

export const REMINDER_DURATION_MINUTES = 10;

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
export function validReminderTime(value: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// Treat date-only values as calendar days. DST never changes the number of
// days between dates, even though it changes the hours between local midnights.
function parseCalendarDay(value: string) {
  const day = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(day.valueOf()) || dateKey(day) !== value) {
    throw new RangeError('Choose a valid plan start date.');
  }
  return day;
}

function dateKey(day: Date) {
  return day.toISOString().slice(0, 10);
}

function shiftDay(day: Date, days: number) {
  return new Date(day.valueOf() + days * DAY_MS);
}

function shiftMonths(day: Date, months: number) {
  const target = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day.getUTCDate(), last));
  return target;
}

function checkpointDay(start: Date, throughMonth: number) {
  const date = shiftMonths(start, throughMonth);
  return throughMonth === 12 ? shiftDay(date, -1) : date;
}

export function yearCheckpointDate(startDate: string, throughMonth: number) {
  return dateKey(checkpointDay(parseCalendarDay(startDate), throughMonth));
}

function nextMonth(day: Date) {
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 1));
}

export function buildReminderSchedule(
  plan: ResolutionPlan,
  intake: Intake,
  preferences: ReminderPreferences,
  now = new Date(),
): ReminderSchedule {
  const { weekday, time, practice } = preferences;
  const validDay = (n: number) => Number.isInteger(n) && n >= 0 && n < WEEKDAYS.length;
  if (!validDay(weekday) || !validReminderTime(time)) {
    throw new RangeError('Choose a valid reminder day and time.');
  }
  if (practice && (!Array.isArray(practice.weekdays) || !practice.weekdays.every(validDay)
      || !validReminderTime(practice.time))) {
    throw new RangeError('Choose valid practice days and a time.');
  }
  const start = parseCalendarDay(intake.startDate);
  const today = parseCalendarDay(localDate(now));
  const kickoff = start >= today ? dateKey(start) : null;
  if (completedGoal(plan)) {
    return { endDate: today < start ? dateKey(start) : dateKey(today), weekly: null, kickoff: null, reviews: [] };
  }
  if (plan.yearPath === null) {
    return { endDate: dateKey(shiftDay(start, 1)), weekly: null, kickoff, reviews: [] };
  }
  const end = shiftMonths(start, 12);
  const anchor = start > today ? start : today;
  const localSeconds = (now.getHours() * 60 + now.getMinutes()) * 60 + now.getSeconds() + now.getMilliseconds() / 1000;
  function recurrence(day: number, at: string, until: Date): Recurrence | null {
    const offset = (day - anchor.getUTCDay() + 7) % 7;
    let first = shiftDay(anchor, offset);
    const [hour, minute] = at.split(':').map(Number);
    const reminderSeconds = (hour * 60 + minute) * 60;
    if (first.valueOf() === today.valueOf() && reminderSeconds < localSeconds) first = shiftDay(first, 7);
    if (first >= until) return null;
    return { date: dateKey(first), count: Math.ceil((until.valueOf() - first.valueOf()) / WEEK_MS) };
  }

  // Practice days count across exactly 52 weeks, even in leap years. A separate
  // series per weekday can skip today's session without dropping the others.
  const sessions: NonNullable<ReminderSchedule['practice']> = [];
  if (practice && plan.goal?.kind === 'weeks') {
    const minutes = plan.goal.minutes;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1200) {
      throw new RangeError('Choose a valid practice duration.');
    }
    const limit = shiftDay(start, 52 * 7);
    for (const day of new Set(practice.weekdays)) {
      const series = recurrence(day, practice.time, limit);
      if (series) sessions.push({ ...series, weekday: day, time: practice.time, minutes });
    }
    sessions.sort((a, b) => a.date.localeCompare(b.date));
  }

  const reviews: { date: string; title: string; detail: string }[] = [];
  if (plan.yearPath) {
    const completed = new Set(plan.yearProgress?.checkIns.filter(entry => entry.outcome === 'met').map(entry => entry.throughMonth));
    for (const stage of plan.yearPath.stages) {
      if (completed.has(stage.throughMonth)) continue;
      const date = checkpointDay(start, stage.throughMonth);
      if (date >= today && date < end) {
        reviews.push({
          date: dateKey(date),
          title: `Resolution Pal: Month ${stage.throughMonth} checkpoint`,
          detail: 'Check progress against this stage of your saved plan and decide what to do next.',
        });
      }
    }
  } else {
    for (const day of plan.milestones) {
      const date = shiftDay(start, day.day);
      if (date >= today && date < end) {
        reviews.push({
          date: dateKey(date),
          title: `Resolution Pal: Day ${day.day} check-in`,
          detail: 'Open your saved plan and compare how things are going with your milestone.',
        });
      }
    }
    if (plan.maintenance) {
      for (let date = nextMonth(shiftDay(start, 90)); date < end; date = nextMonth(date)) {
        if (date >= today) {
          reviews.push({
            date: dateKey(date),
            title: 'Resolution Pal: Monthly review',
            detail: 'Check the progress measure in your saved plan. Decide what to keep, shrink, or change.',
          });
        }
      }
    }
  }
  const includeWeekly = preferences.includeWeekly ?? (plan.yearPath === undefined);
  return {
    endDate: dateKey(end),
    weekly: includeWeekly ? recurrence(weekday, time, end) : null,
    ...(sessions.length && { practice: sessions }),
    kickoff,
    reviews,
  };
}

function compactDate(value: string) {
  return value.replaceAll('-', '');
}

function escapeText(value: string) {
  return value.replaceAll('\\', '\\\\')
    .replace(/\r\n|[\r\n]/g, '\\n')
    .replace(/[;,]/g, char => `\\${char}`)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
}

function foldLine(value: string) {
  const encoder = new TextEncoder();
  let length = 0;
  let line = '';
  for (const char of value) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) {
      line += '\r\n ';
      length = 1;
    }
    line += char;
    length += bytes;
  }
  return line;
}

function planFingerprint(plan: ResolutionPlan, intake: Intake) {
  // A stable opaque identifier for re-export, rather than sending plan text as a UID.
  let hash = 0xcbf29ce484222325n;
  const identity = JSON.stringify([plan.title, plan.resolution, intake.startDate, intake.minutesPerWeek]);
  for (const char of identity) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0)!)) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

export function calendarAsIcs(
  plan: ResolutionPlan,
  intake: Intake,
  preferences: ReminderPreferences,
  now = new Date(),
) {
  const { kickoff, weekly, reviews, practice = [] } = buildReminderSchedule(plan, intake, preferences, now);
  if (!kickoff && !weekly && !practice.length && !reviews.length) throw new RangeError('This plan has no upcoming reminders.');

  const dtstamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const fingerprint = planFingerprint(plan, intake);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Resolution Pal//Calendar reminders//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Resolution Pal',
  ];

  function addEvent(key: string, title: string, detail: string, timing: string[], alarm = false) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${fingerprint}-${key}@resolutionpal.com`,
      `DTSTAMP:${dtstamp}`,
      ...timing,
      `SUMMARY:${escapeText(title)}`,
      `DESCRIPTION:${escapeText(detail + '\nOpen in the browser where your plan is saved: https://resolutionpal.com/plan')}`,
      'URL:https://resolutionpal.com/plan',
      'CLASS:PRIVATE',
      'TRANSP:TRANSPARENT',
    );
    if (alarm) {
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:-PT10M',
        'DESCRIPTION:Open your Resolution Pal plan.',
        'END:VALARM',
      );
    }
    lines.push('END:VEVENT');
  }

  function addAllDay(date: string, key: string, title: string, detail: string) {
    addEvent(key, title, detail, [
      `DTSTART;VALUE=DATE:${compactDate(date)}`,
      `DTEND;VALUE=DATE:${compactDate(dateKey(shiftDay(parseCalendarDay(date), 1)))}`,
    ]);
  }

  if (kickoff) {
    addAllDay(kickoff, 'start', 'Resolution Pal: Start your plan', 'Open your saved plan and choose a first-week action to start.');
  }
  if (weekly) {
    const time = preferences.time.replace(':', '');
    addEvent(`weekly-${preferences.weekday}-${time}`, 'Resolution Pal: Weekly check-in',
      'Look at your saved plan. Choose the next small action, or use your busy-week version if you’re short on time.', [
        // Floating time preserves the chosen clock time in the importing calendar.
        `DTSTART:${compactDate(weekly.date)}T${time}00`,
        `DURATION:PT${REMINDER_DURATION_MINUTES}M`,
        `RRULE:FREQ=WEEKLY;BYDAY=${WEEKDAYS[preferences.weekday]};COUNT=${weekly.count}`,
      ], true);
  }
  for (const session of practice) {
    const time = session.time.replace(':', '');
    addEvent(`practice-${session.weekday}-${time}-${session.minutes}`, 'Resolution Pal: Practice time',
      'Open your saved plan for the next step or try the smaller version.', [
        `DTSTART:${compactDate(session.date)}T${time}00`,
        `DURATION:PT${session.minutes}M`,
        `RRULE:FREQ=WEEKLY;BYDAY=${WEEKDAYS[session.weekday]};COUNT=${session.count}`,
      ], true);
  }
  for (const review of reviews) {
    addAllDay(review.date, `review-${compactDate(review.date)}`, review.title, review.detail);
  }
  return [...lines, 'END:VCALENDAR'].map(foldLine).join('\r\n') + '\r\n';
}
