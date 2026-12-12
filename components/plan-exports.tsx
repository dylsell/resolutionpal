import { completedGoal } from '@/lib/workshop';
import { useState } from 'react';
import { planAsAgentHandoff } from '@/lib/agent-handoff';
import { buildReminderSchedule, calendarAsIcs } from '@/lib/calendar';
import { formatDate, localDate } from '@/lib/dates';
import type { Intake, ResolutionPlan } from '@/lib/types';

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const suggestedTime = '18:00';
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });

function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try { link.click(); }
  finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export default function PlanExports({ plan, intake }: { plan: ResolutionPlan; intake: Intake }) {
  const [weekday, setWeekday] = useState(() => new Date(`${intake.startDate}T00:00:00Z`).getUTCDay());
  const [selectedTime, setSelectedTime] = useState(suggestedTime);
  const [status, setStatus] = useState('');
  const [includeWeekly, setIncludeWeekly] = useState(false);
  const finite = plan.yearPath === null;
  const annual = Boolean(plan.yearPath);
  const finished=completedGoal(plan);
  const preferences = { weekday, time: selectedTime || suggestedTime, includeWeekly: annual ? includeWeekly : undefined };
  const timeLabel = timeFormat.format(new Date(`2000-01-01T${preferences.time}:00Z`));
  const now = new Date();
  const { endDate, kickoff, weekly, reviews } = buildReminderSchedule(plan, intake, preferences, now);
  const planYearIsOpen = !finite && localDate(now) < endDate;
  const showWeeklyFields = planYearIsOpen && (!annual || includeWeekly);
  const hasCalendarDates = Boolean(kickoff || weekly || reviews.length);

  function downloadCalendar() {
    try {
      download(calendarAsIcs(plan, intake, preferences), 'resolution-pal-reminders.ics', 'text/calendar;charset=utf-8');
      setStatus('Calendar file ready to import.');
    } catch (error) {
      setStatus(error instanceof RangeError ? 'No calendar reminders match your current schedule.' : 'The calendar file couldn’t be downloaded. Please try again.');
    }
  }

  function downloadHandoff() {
    try {
      download(planAsAgentHandoff(plan, intake, preferences), 'resolution-pal-agent-handoff.md', 'text/markdown;charset=utf-8');
      setStatus('Handoff ready to share with your agent.');
    } catch {
      setStatus('The handoff couldn’t be downloaded. Please try again.');
    }
  }

  return (
    <section className="plan-exports no-print" aria-labelledby="plan-exports-title">
      <h2 id="plan-exports-title">Keep your plan on track</h2>
      <p>{finished?'Your plan is complete. Keep a copy for your next adventure.':finite
        ? 'Add a kickoff to your calendar, or give an agent your plan to help you finish.'
        : annual
          ? 'Put your year’s checkpoints on your calendar, or give an agent your plan and schedule.'
          : 'Bring reminders into your calendar, or give an agent your plan and a schedule to review with you.'}</p>
      {annual && planYearIsOpen && (
        <div className="plan-export-actions">
          <label>
            <input
              type="checkbox"
              checked={includeWeekly}
              onChange={event => { setIncludeWeekly(event.currentTarget.checked); setStatus(''); }}
            />{' '}
            Include a weekly check-in
          </label>
        </div>
      )}
      {showWeeklyFields && (
        <div className="plan-export-fields">
          <label>
            Weekly reminder day
            <select value={weekday} onChange={e => { setWeekday(Number(e.target.value)); setStatus(''); }}>
              {weekdays.map((day, index) => <option key={day} value={index}>{day}</option>)}
            </select>
          </label>
          <label>
            Local time
            <input type="time" value={selectedTime} aria-describedby="plan-export-time-hint" onChange={e => { setSelectedTime(e.target.value); setStatus(''); }} />
          </label>
          <p className="plan-export-note" id="plan-export-time-hint">Leave blank to use the suggested time, 6:00 PM.</p>
        </div>
      )}
      <div className="plan-export-preview" aria-live="polite">
        {weekly && (
          <p><strong>First weekly reminder</strong> {formatDate(weekly.date)} at {timeLabel} · {weekly.count} in total</p>
        )}
        {!weekly && showWeeklyFields && <p>Try another day or time to see if a weekly reminder fits before your plan year ends.</p>}
        {kickoff && <p><strong>Plan start</strong> {formatDate(kickoff, true)} · all day</p>}
        {reviews.length > 0 && (
          <p><strong>{annual ? 'Next all-day checkpoint' : 'Next all-day review'}</strong> {formatDate(reviews[0].date, true)} · {reviews.length} in total</p>
        )}
        {!finished && finite && !kickoff && <p>Your kickoff date has passed. You can still share the agent handoff.</p>}
        {!finished && !finite && !planYearIsOpen && <p>No reminders remain in this plan’s first year. The agent handoff is still available.</p>}
      </div>
      <div className="plan-export-actions">
        {hasCalendarDates && <button className="button plan-export-calendar" type="button" onClick={downloadCalendar}>Download calendar (.ics)</button>}
        <button className="button button-outline" type="button" onClick={downloadHandoff}>Download agent handoff (.md)</button>
      </div>
      {hasCalendarDates && (
        <p className="plan-export-note">
          Times use your importing calendar’s time zone. Choose a private calendar and check its notifications after import.{' '}
          <a href="https://support.google.com/calendar/answer/37118" target="_blank" rel="noreferrer">How to import into Google Calendar</a>
        </p>
      )}
      <p className="plan-export-status" role="status">{status}</p>
    </section>
  );
}
