import { useState } from 'react';
import { Bot, Check, ChevronDown, Copy, Download, MessageCircle, X } from 'lucide-react';
import { checkInExample, coachingStyles } from '@/lib/agent-handoff';
import { buildReminderSchedule, validReminderTime } from '@/lib/calendar';
import { formatDate } from '@/lib/dates';
import { track } from '@/lib/client';
import { downloadAgentBrief, timeLabel, weekdays, usePlanExports } from './plan-exports';
import s from './agent-brief.module.css';

export default function AgentBrief() {
  const [open, setOpen] = useState(false);
  const {
    plan,
    intake,
    today,
    finite,
    finished,
    weekday,
    setWeekday,
    selectedTime: time,
    setSelectedTime: setTime,
    agent,
    setCoaching,
    brief,
  } = usePlanExports();
  const [result, setResult] = useState<'download' | 'copy' | 'failed' | 'manual'>();
  const [promptStatus, setPromptStatus] = useState<'copied' | 'manual'>();
  const { style, onDemand } = agent;
  const { weekly, endDate } = buildReminderSchedule(plan, intake, agent);
  const canSchedule = !onDemand && !finished && !finite && today < endDate;
  const starter = finished
    ? 'Read my resolution and help me reflect on what worked. Ask me one question at a time.'
    : onDemand
      ? 'Coach me when I return to this chat. Please don’t schedule messages. What’s my next step?'
      : 'Be my accountability partner. Read my brief, tell me what check-ins you can actually do, and ask before setting anything up. What’s my next step?';

  async function exportBrief(method: 'download' | 'copy') {
    const text = brief();
    setPromptStatus(undefined);
    try {
      if (method === 'download') downloadAgentBrief(text);
      else {
        await navigator.clipboard.writeText(text);
        track('agent_copy');
      }
      setResult(method);
    } catch {
      setResult(method === 'download' ? 'failed' : 'manual');
    }
  }

  async function copyStarter() {
    try {
      await navigator.clipboard.writeText(starter);
      setPromptStatus('copied');
    } catch {
      setPromptStatus('manual');
    }
  }

  return (
    <section className={s.brief + ' no-print'} aria-labelledby="agent-brief-heading">
      <div className={s.summary}>
        <div className={s.lead}>
          <span className={s.icon}>
            <Bot size={27} aria-hidden />
          </span>
          <div>
            <h2 id="agent-brief-heading">
              {finished ? 'Reflect with your AI agent' : 'Make your AI agent your accountability partner'}
            </h2>
            <p>
              {finished
                ? 'Share your progress and look back on what worked.'
                : onDemand
                  ? 'Give it your goal and a fallback. You decide when to check in.'
                  : weekly
                    ? `Give it your goal, a fallback and a script for ${style.toLowerCase()} ${weekdays[weekday]} check-ins.`
                    : 'Give it your goal, check-in plan and a way to help when you get stuck.'}
            </p>
          </div>
        </div>
        <div className={s.actions}>
          <button
            className={s.primary}
            aria-label="Download agent brief (.md)"
            type="button"
            onClick={() => exportBrief('download')}
          >
            <Download size={18} aria-hidden />{' '}
            <span>
              Download <span className={s.long}>agent brief </span>(.md)
            </span>
          </button>
          <button type="button" onClick={() => exportBrief('copy')}>
            <Copy size={17} aria-hidden /> Copy brief
          </button>
        </div>
      </div>
      <div className={s.tools}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="agent-settings"
          onClick={() => setOpen(!open)}
        >
          Customize &amp; preview <ChevronDown size={17} aria-hidden />
        </button>
        <span>
          {agent.includeContext
            ? 'Includes your plan, progress and interview notes.'
            : 'Includes your plan and progress.'}{' '}
          Share only with an agent you trust.
        </span>
      </div>
      <div role="status" className={s.status}>
        {result === 'download' && 'File ready. Attach it to a new chat with your AI agent.'}
        {result === 'copy' &&
          'Brief copied. Paste it into your agent’s chat before copying the starter prompt.'}
        {result === 'failed' && 'Download failed. Try copying the brief instead.'}
        {result === 'manual' && 'Select and copy the brief below, then paste it into a chat with your agent.'}
      </div>
      {result === 'manual' && (
        <textarea
          readOnly
          aria-label="Copy agent brief manually"
          rows={6}
          value={brief()}
          onFocus={(e) => e.target.select()}
        />
      )}
      <div id="agent-settings" hidden={!open}>
        {open && (
          <>
            {!finished && (
              <div className={s.settings}>
                <div>
                  <fieldset>
                    <legend>How should your agent check in?</legend>
                    <div className={s.styles}>
                      {(Object.keys(coachingStyles) as (keyof typeof coachingStyles)[]).map((tone) => (
                        <button
                          type="button"
                          key={tone}
                          aria-pressed={tone === style}
                          onClick={() => {
                            setCoaching((current) => ({ ...current, style: tone }));
                            setResult(undefined);
                          }}
                        >
                          {tone}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <label className={s.notes}>
                    <input
                      type="checkbox"
                      checked={onDemand}
                      onChange={(e) => {
                        const manual = e.target.checked;
                        setCoaching((current) => ({ ...current, onDemand: manual }));
                        setResult(undefined);
                        setPromptStatus(undefined);
                      }}
                    />
                    Only check in when I ask
                  </label>
                  {canSchedule && (
                    <div className={s.timing} onChange={() => setResult(undefined)}>
                      <label>
                        Check-in day
                        <select value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
                          {weekdays.map((day, index) => (
                            <option key={day} value={index}>
                              {day}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Check-in time
                        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                      </label>
                      {!validReminderTime(time) && <p>Using 6 PM until you choose a time.</p>}
                    </div>
                  )}
                </div>
                <div className={s.sample} aria-live="polite">
                  <strong>
                    <MessageCircle size={17} aria-hidden /> Sample check-in
                  </strong>
                  <p>“{checkInExample(plan, style)}”</p>
                  <span>
                    {onDemand
                      ? 'You start every conversation. No outreach or scheduled reminders.'
                      : weekly
                        ? `${weekdays[weekday]} at ${timeLabel(agent.time)} local time · Starts ${formatDate(weekly.date, true)}`
                        : finite
                          ? 'One task at a time, with an optional follow-up.'
                          : 'No weekly check-ins left in your plan year.'}
                  </span>
                </div>
              </div>
            )}
            {plan.context && Object.values(plan.context).some(Boolean) && (
              <label className={s.notes}>
                <input
                  type="checkbox"
                  aria-label="Include interview notes"
                  checked={agent.includeContext ?? false}
                  onChange={(e) => {
                    const includeContext = e.target.checked;
                    setCoaching((current) => ({ ...current, includeContext }));
                    setResult(undefined);
                  }}
                />
                <span>
                  Include interview notes
                  <small>Add your own words about what helps, what gets in the way and your budget.</small>
                </span>
              </label>
            )}
            <details className={s.review}>
              <summary>Review full Markdown</summary>
              <p>Check for personal details before sharing. You can edit the downloaded file.</p>
              <textarea readOnly aria-label="Full agent brief" rows={10} value={brief()} />
            </details>
          </>
        )}
      </div>
      {(open || (result && result !== 'failed')) && (
        <div className={s.starter}>
          <div>
            <strong>Upload the file or paste the brief, then ask</strong>
            <button
              type="button"
              aria-label="Close agent instructions"
              onClick={() => {
                setOpen(false);
                setResult(undefined);
                setPromptStatus(undefined);
              }}
            >
              <X size={18} aria-hidden />
            </button>
          </div>
          <p>“{starter}”</p>
          <button type="button" onClick={copyStarter}>
            {promptStatus === 'copied' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            {promptStatus === 'copied' ? 'Prompt copied' : 'Copy starter prompt'}
          </button>
          {promptStatus === 'manual' && <p role="status">Select and copy the prompt above.</p>}
          <small>
            {finished
              ? 'This file is a snapshot of your progress.'
              : onDemand
                ? 'Your brief asks your agent to wait for you to start each check-in.'
                : 'Nothing is scheduled yet. If your agent can’t send reminders, use the calendar file in Reminders.'}{' '}
            Your agent’s updates won’t sync back here.
          </small>
        </div>
      )}
    </section>
  );
}
