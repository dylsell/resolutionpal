import { createContext, useContext, useState, type ReactNode } from 'react';
import { Bell, CalendarDays, CalendarPlus, Clock3, FileDown, Flag, Milestone } from 'lucide-react';
import { completedGoal } from '@/lib/workshop';
import { coachingDefaults, planAsAgentHandoff, type CoachingPreferences } from '@/lib/agent-handoff';
import { track } from '@/lib/client';
import {
  buildReminderSchedule,
  calendarAsIcs,
  validReminderTime,
  type ReminderPreferences,
} from '@/lib/calendar';
import { addDays, formatDate, localDate } from '@/lib/dates';
import type { Intake, ResolutionPlan } from '@/lib/types';
import type { QuickInput } from '@/lib/quick-plan';
import s from './reminders.module.css';

export const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const week = [1, 2, 3, 4, 5, 6, 0];
const suggestedTime = '18:00';
const cueTimes = new Map([
  ['After breakfast', '08:30'],
  ['After lunch', '13:00'],
  ['After work', '17:30'],
  ['After dinner', '19:30'],
  ['Before bed', '21:00'],
]);
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
export const timeLabel = (time: string) => timeFormat.format(new Date(`2000-01-01T${time}:00Z`));

function suggestedDays(first: number, sessions: number, chosen?: number[]) {
  if (
    Array.isArray(chosen) &&
    chosen.length === sessions &&
    new Set(chosen).size === sessions &&
    chosen.every((day) => Number.isInteger(day) && day >= 0 && day < 7)
  )
    return chosen;
  return Array.from({ length: sessions }, (_, i) => (first + Math.floor((i * 7) / sessions)) % 7);
}

function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function downloadAgentBrief(text: string) {
  download(text, 'resolution-pal-agent-handoff.md', 'text/markdown;charset=utf-8');
  track('agent_download');
}

function useSettings(plan: ResolutionPlan, intake: Intake, quick?: QuickInput) {
  const [overrides, setCoaching] = useState<CoachingPreferences>({});
  const coaching = { ...coachingDefaults(plan), ...overrides };
  const first = new Date(`${intake.startDate}T00:00:00Z`).getUTCDay();
  const habit = plan.goal?.kind === 'weeks' ? plan.goal : undefined;
  const suggestedPractice = cueTimes.get(quick?.cue ?? '') ?? '08:00';
  const [days, setDays] = useState(() => suggestedDays(first, habit?.sessions ?? 0, quick?.weekdays));
  const [practiceTime, setPracticeTime] = useState(suggestedPractice);
  // Guided interviews choose a frequency, not fixed weekdays. Only propose
  // calendar slots the visitor picked, especially for people on rotating shifts.
  const [includePractice, setIncludePractice] = useState(!!quick?.weekdays?.length);
  const [weekday, setWeekday] = useState(first);
  const [selectedTime, setSelectedTime] = useState(suggestedTime);
  const [includeWeekly, setIncludeWeekly] = useState(plan.yearPath === undefined);
  const finite = plan.yearPath === null;
  const finished = completedGoal(plan);
  const now = new Date();
  const today = localDate(now);
  const canPractice = !finished && !finite && habit && today < addDays(intake.startDate, 52 * 7);
  const preferences: ReminderPreferences = {
    weekday,
    time: validReminderTime(selectedTime) ? selectedTime : suggestedTime,
    includeWeekly,
    practice:
      canPractice && includePractice
        ? { weekdays: days, time: validReminderTime(practiceTime) ? practiceTime : suggestedPractice }
        : undefined,
  };
  // A calendar can be used independently. Both Markdown buttons refer to this same brief.
  const agent = { ...preferences, ...coaching, includeWeekly: !coaching.onDemand };
  const brief = () => planAsAgentHandoff(plan, intake, agent);
  return {
    plan,
    intake,
    habit,
    suggestedPractice,
    days,
    setDays,
    practiceTime,
    setPracticeTime,
    includePractice,
    setIncludePractice,
    weekday,
    setWeekday,
    selectedTime,
    setSelectedTime,
    includeWeekly,
    setIncludeWeekly,
    finite,
    finished,
    today,
    canPractice,
    preferences,
    agent,
    brief,
    setCoaching,
  };
}

const ExportSettings = createContext<ReturnType<typeof useSettings> | null>(null);
export function ExportProvider({
  plan,
  intake,
  quick,
  children,
}: {
  plan: ResolutionPlan;
  intake: Intake;
  quick?: QuickInput;
  children: ReactNode;
}) {
  const value = useSettings(plan, intake, quick);
  return <ExportSettings.Provider value={value}>{children}</ExportSettings.Provider>;
}

export function usePlanExports() {
  const settings = useContext(ExportSettings);
  if (!settings) throw new Error('Missing plan export settings');
  return settings;
}

export default function PlanExports() {
  const {
    plan,
    intake,
    habit,
    suggestedPractice,
    days,
    setDays,
    practiceTime,
    setPracticeTime,
    includePractice,
    setIncludePractice,
    weekday,
    setWeekday,
    selectedTime,
    setSelectedTime,
    includeWeekly,
    setIncludeWeekly,
    finite,
    finished,
    today,
    canPractice,
    preferences,
    brief,
  } = usePlanExports();
  const annual = Boolean(plan.yearPath);
  const [status, setStatus] = useState('');
  const {
    endDate,
    kickoff,
    weekly,
    reviews,
    practice = [],
  } = buildReminderSchedule(plan, intake, preferences);
  const planYearIsOpen = !finished && !finite && today < endDate;
  const count = practice.reduce((total, day) => total + day.count, 0);
  const hasCalendarDates = Boolean(kickoff || weekly || reviews.length || count);
  const missingDay = preferences.practice && !days.length;
  const scheduled = week.filter((d) => practice.some((series) => series.weekday === d));
  const dayLabel =
    scheduled.length === 7 ? 'Every day' : scheduled.map((d) => weekdays[d].slice(0, 3)).join(', ');

  function toggleDay(day: number) {
    setDays((current) => (current.includes(day) ? current.filter((d) => d !== day) : [...current, day]));
    setStatus('');
  }

  function downloadCalendar() {
    try {
      download(
        calendarAsIcs(plan, intake, preferences),
        'resolution-pal-reminders.ics',
        'text/calendar;charset=utf-8',
      );
      setStatus('File ready. Import it into your calendar to turn on reminders.');
    } catch (error) {
      setStatus(
        error instanceof RangeError
          ? 'No calendar reminders match your current schedule.'
          : 'The calendar file couldn’t be downloaded. Please try again.',
      );
    }
  }

  function downloadHandoff() {
    try {
      downloadAgentBrief(brief());
      setStatus('Your handoff includes your personal plan. Only share it with an agent you trust.');
    } catch {
      setStatus('The handoff couldn’t be downloaded. Please try again.');
    }
  }

  return (
    <section className={'plan-exports no-print ' + s.card} aria-labelledby="plan-exports-title">
      <h2 id="plan-exports-title">
        {finished ? 'Save your progress' : finite ? 'Your kickoff' : 'Make time for it'}
      </h2>
      {finished ? (
        <p>Keep a copy of your completed plan and check-ins.</p>
      ) : (
        hasCalendarDates && (
          <p>Import one calendar file to get reminders. Event titles keep your goal private.</p>
        )
      )}
      {!finished && (
        <div className={planYearIsOpen ? s.columns : undefined}>
          {planYearIsOpen && (
            <div className={s.settings} onChange={() => setStatus('')}>
              {canPractice && habit && (
                <div>
                  <label className={s.toggle}>
                    <input
                      type="checkbox"
                      checked={includePractice}
                      onChange={(e) => setIncludePractice(e.target.checked)}
                    />
                    Include practice sessions
                  </label>
                  {includePractice && (
                    <fieldset className={s.sessions}>
                      <legend>Practice days</legend>
                      <div className={s.days}>
                        {week.map((d) => (
                          <button
                            key={d}
                            type="button"
                            aria-label={weekdays[d]}
                            aria-pressed={days.includes(d)}
                            onClick={() => toggleDay(d)}
                          >
                            {weekdays[d].slice(0, 2)}
                          </button>
                        ))}
                      </div>
                      {missingDay ? (
                        <p role="alert">Choose a day or turn off practice sessions.</p>
                      ) : (
                        <p>
                          {habit.minutes} min each · {days.length} {days.length === 1 ? 'day' : 'days'} a week
                          {days.length !== habit.sessions &&
                            ` · Your target stays at ${habit.sessions} ${habit.sessions === 1 ? 'day' : 'days'}.`}
                        </p>
                      )}
                      <label>
                        Practice time
                        <input
                          type="time"
                          value={practiceTime}
                          onChange={(e) => setPracticeTime(e.target.value)}
                        />
                      </label>
                      {!validReminderTime(practiceTime) && (
                        <p>Using {timeLabel(suggestedPractice)} until you pick a time.</p>
                      )}
                    </fieldset>
                  )}
                </div>
              )}
              <label className={s.toggle}>
                <input
                  type="checkbox"
                  checked={includeWeekly}
                  onChange={(e) => setIncludeWeekly(e.target.checked)}
                />
                Include a weekly check-in
              </label>
              <small className={s.hint}>
                This checkbox controls your calendar. Use Customize &amp; preview above for agent check-ins.
              </small>
              {includeWeekly && (
                <div className={'plan-export-fields ' + s.fields}>
                  <label>
                    Weekly reminder day
                    <select value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
                      {weekdays.map((day, index) => (
                        <option key={day} value={index}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Local time
                    <input
                      type="time"
                      value={selectedTime}
                      onChange={(e) => setSelectedTime(e.target.value)}
                    />
                  </label>
                  {!validReminderTime(selectedTime) && (
                    <p>Using {timeLabel(suggestedTime)} until you pick a time.</p>
                  )}
                </div>
              )}
            </div>
          )}
          <div className={'plan-export-preview ' + s.preview} aria-live="polite">
            {hasCalendarDates && (
              <h3>
                <CalendarDays size={21} aria-hidden /> In your calendar
              </h3>
            )}
            {kickoff && (
              <p>
                <Flag aria-hidden />
                <span>
                  <strong>Plan start</strong>
                  {formatDate(kickoff)} · All day
                </span>
              </p>
            )}
            {count > 0 && (
              <p>
                <Clock3 aria-hidden />
                <span>
                  <strong>
                    {count} practice {count === 1 ? 'session' : 'sessions'}
                  </strong>
                  {dayLabel} at {timeLabel(practice[0].time)}
                  <br />
                  {practice[0].minutes} min each · Starts {formatDate(practice[0].date, true)}
                </span>
              </p>
            )}
            {!count && preferences.practice && !missingDay && (
              <span>Those practice times have passed. Choose another day or time.</span>
            )}
            {weekly && (
              <p>
                <Bell aria-hidden />
                <span>
                  <strong>
                    {weekly.count} weekly {weekly.count === 1 ? 'check-in' : 'check-ins'}
                  </strong>
                  {weekdays[weekday]} at {timeLabel(preferences.time)} · Starts{' '}
                  {formatDate(weekly.date, true)}
                </span>
              </p>
            )}
            {!weekly && planYearIsOpen && includeWeekly && (
              <span>No check-in fits before your plan year ends. Try another day or time.</span>
            )}
            {reviews.length > 0 && (
              <p>
                <Milestone aria-hidden />
                <span>
                  <strong>
                    {reviews.length} all-day {annual ? 'checkpoint' : 'review'}
                    {reviews.length === 1 ? '' : 's'}
                  </strong>
                  Next on {formatDate(reviews[0].date)}
                </span>
              </p>
            )}
            {finite && !kickoff && (
              <span>Your kickoff date has passed. You can still share the agent handoff.</span>
            )}
            {!finite && !planYearIsOpen && (
              <span>No reminders remain in your plan year. You can still download the handoff.</span>
            )}
            {!hasCalendarDates && planYearIsOpen && !includeWeekly && !preferences.practice && (
              <span>Choose your reminders to see them here.</span>
            )}
          </div>
        </div>
      )}
      <div className={'plan-export-actions ' + s.actions}>
        {hasCalendarDates && (
          <button
            className={'button plan-export-calendar ' + s.calendar}
            type="button"
            onClick={downloadCalendar}
            disabled={missingDay}
          >
            <CalendarPlus size={19} aria-hidden /> Download calendar (.ics)
          </button>
        )}
        <button className="button button-outline" type="button" onClick={downloadHandoff}>
          <FileDown size={19} aria-hidden /> Download agent handoff (.md)
        </button>
      </div>
      <p className={'plan-export-status ' + s.status} role="status">
        {status}
      </p>
      {hasCalendarDates && (
        <p className={'plan-export-note ' + s.note}>
          Import once into a private calendar. Times follow its time zone. Check notifications after import.{' '}
          <a href="https://support.google.com/calendar/answer/37118" target="_blank" rel="noreferrer">
            Google Calendar instructions
          </a>
        </p>
      )}
    </section>
  );
}
