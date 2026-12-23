import { useEffect, useRef, useState } from 'react';
import { CalendarPlus, ChevronRight, Play, Sprout, Timer } from 'lucide-react';
import { goalProgress } from '@/lib/goal';
import { sessionInfo } from '@/lib/session';
import type { QuickInput } from '@/lib/quick-plan';
import Link from 'next/link';
import GoalMeter from './goal-meter';
import { Pal, Toy } from './pal';
import type { Intake, ResolutionPlan } from '@/lib/types';
import { localDate, formatDate, addDays } from '@/lib/dates';
import { yearCheckpointDate } from '@/lib/calendar';
import {
  weekOf,
  logUnits,
  recordWeek,
  outcomes,
  type Companion,
  type Weekly,
  type ObjectId,
} from '@/lib/workshop';
import { postApi, track } from '@/lib/client';

const labels = ['I did it', 'I did a little', 'I got stuck', 'Let’s change something'];
const obstacles = {
  time: 'Too little time',
  access: 'Missing something',
  enjoyment: 'Lost interest',
  difficulty: 'Too hard',
};
const attempted = (week: Weekly) => ['full', 'little'].includes(week.outcome);
export default function WeeklyVisit({
  plan,
  intake,
  update,
  quick,
  openSession,
  roadmap,
  reminders,
}: {
  quick?: QuickInput;
  openSession: (index: number, tiny: boolean, action?: string) => void;
  roadmap: () => void;
  reminders: () => void;
  plan: ResolutionPlan;
  intake: Intake;
  update: (c: Companion) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const { startDate } = intake;
  const [today, setToday] = useState(() => localDate());
  useEffect(() => {
    const refresh = () => setToday(localDate());
    window.addEventListener('focus', refresh);
    const interval = setInterval(refresh, 60000);
    return () => {
      window.removeEventListener('focus', refresh);
      clearInterval(interval);
    };
  }, []);
  const companion = plan.companion ?? {};
  const counted = plan.goal && plan.goal.kind !== 'once';
  const weeks = companion.weeks ?? [];
  const last = weeks.at(-1);
  const index = weekOf(startDate, today);
  const current = last && weekOf(startDate, last.day) === index ? last : undefined;
  const stages = plan.yearPath?.stages;
  const met = plan.yearProgress?.checkIns.filter((s) => s.outcome === 'met') ?? [];
  const stage = stages?.[met.length];
  const finite = plan.yearPath === null;
  const closed = finite
    ? !!companion.finished
    : today > yearCheckpointDate(startDate, 12) || !!(stages && !stage);
  const missed = last
    ? index - weekOf(startDate, last.day) > 1
    : index > 0 && !plan.firstWeekProgress?.completed.length;
  const reached =
    plan.goal &&
    plan.goal.kind !== 'once' &&
    goalProgress(plan.goal, companion.tallies ?? []) >= plan.goal.count;
  const practice = plan.firstWeekProgress;
  const tried = !!(practice?.firstPracticeOn || practice?.smallerTriedOn);
  const wins = weeks.filter(attempted);
  const returned = wins.some((w) =>
    weeks.some(
      (p) =>
        weekOf(startDate, p.day) < weekOf(startDate, w.day) &&
        (!attempted(p) || weekOf(startDate, w.day) - weekOf(startDate, p.day) > 1),
    ),
  );
  const badges: [ObjectId, string][] = [['star', 'Made a resolution']];
  if (tried || wins.length || companion.tallies?.length) badges.push(['shoe', 'First attempt']);
  if (practice?.smallerTriedOn || weeks.some((w) => w.outcome === 'little'))
    badges.push(['plant', 'Small steps']);
  if (returned) badges.push(['heart', 'Came back']);
  if (met.length) badges.push(['target', 'Reached a checkpoint']);
  if (reached) badges.push(['robot', 'Reached my target']);
  if (closed) badges.push(['gift', 'Looked back']);
  const selected = badges.find(([item]) => item === companion.pin)?.[0] ?? badges.at(-1)?.[0];
  const jobIndex = plan.firstWeek.findIndex((_, i) => !practice?.completed.includes(i));
  const job = plan.firstWeek[jobIndex];
  const lastOutcome = plan.yearProgress?.checkIns.at(-1)?.outcome;
  const next =
    (lastOutcome === 'change' ? stage?.adjustment : stage?.nextAttempt) ??
    plan.weeklyRoutine[0]?.action ??
    plan.minimumVersion;
  const restart =
    !reached &&
    !!((missed && (!job || job.kind === 'practice')) || current?.outcome === 'stuck') &&
    !current?.suggestion;
  const first =
    job &&
    (index <= 0 || !practice?.firstPracticeOn) &&
    !current?.suggestion &&
    current?.outcome !== 'change';
  const sessionIndex = first ? jobIndex : -1;
  const { minutes, guide } = sessionInfo(plan, sessionIndex);
  const start = today < startDate ? startDate : today;
  const scheduled =
    quick?.weekdays &&
    Array.from({ length: 8 }, (_, i) => addDays(start, i)).find(
      (d) => d !== plan.lastSessionDay && quick.weekdays!.includes(new Date(d + 'T12:00').getDay()),
    );
  const focus =
    current?.suggestion ?? (current?.outcome === 'change' ? (stage?.adjustment ?? plan.obstaclePlan) : next);
  const action = first
    ? job.title
    : current?.suggestion
      ? 'New approach'
      : (stage?.title ?? 'Your next session');
  const showResource = first && plan.resourceBrief && (plan.resourceBrief.actionIndex ?? 0) === jobIndex;
  const startSession = (tiny: boolean) => openSession(sessionIndex, tiny, focus);
  function report(outcome: Weekly['outcome']) {
    if (active.current || current?.outcome === outcome) return;
    const c = recordWeek(plan, startDate, outcome, today);
    if (!current) track('week_checked');
    if ((outcome === 'full' || outcome === 'little') && (!current || !attempted(current))) {
      track(outcome === 'full' ? 'week_attempt' : 'week_little');
      if (missed) track('week_return');
    }
    update(c);
    setError('');
  }
  async function rethink(obstacle: keyof typeof obstacles) {
    if (!current || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError('');
    try {
      const { suggestion } = await postApi<{ suggestion: string }>(
        '/api/adjust',
        {
          requestId: crypto.randomUUID(),
          resolution: plan.resolution,
          action: job && index === 0 ? job.detail : next,
          fallback: plan.minimumVersion,
          obstacle,
          minutesPerWeek: intake.minutesPerWeek,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      update({ ...companion, weeks: weeks.map((w) => (w.day === current.day ? { ...w, suggestion } : w)) });
      track('week_adjusted');
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : 'Try that smaller step for now.');
    } finally {
      active.current = null;
      setBusy(false);
    }
  }
  return (
    <section className="weekly no-print" id="check-in">
      <div className="mission">
        <div className="trophies">
          <div className="prize" key={badges.length}>
            <Pal
              mood={
                busy
                  ? 'think'
                  : closed || reached
                    ? 'win'
                    : current && attempted(current)
                      ? 'cheer'
                      : 'listen'
              }
              pin={selected}
            />
          </div>
          <details>
            <summary>
              {badges.length} {badges.length === 1 ? 'keepsake' : 'keepsakes'}
            </summary>
            <p>Pick a pin for my hat</p>
            {badges.map(([name, label]) => (
              <button
                disabled={busy}
                aria-pressed={selected === name}
                key={name}
                onClick={() => update({ ...companion, pin: name })}
              >
                <Toy name={name} />
                {label}
              </button>
            ))}
          </details>
        </div>
        {closed ? (
          <>
            <h2>Look what you did!</h2>
            <p>{plan.encouragement}</p>
          </>
        ) : (
          <>
            <span className="chapter">
              <Timer size={17} />{' '}
              {reached ? 'Target reached!' : restart ? 'A fresh start' : first ? 'Up next' : 'Next session'}
            </span>
            <h2>{restart ? 'Ease back in.' : reached ? 'You did it!' : action}</h2>
            <p aria-live="polite">
              {reached
                ? 'Your goal is in the books. Come back for a bonus session whenever you like.'
                : restart
                  ? plan.minimumVersion
                  : first
                    ? (guide?.steps[0] ?? job.detail)
                    : focus}
            </p>
            {showResource &&
              (plan.chosenResource ? (
                <a
                  href={plan.chosenResource.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="resource-shortcut"
                >
                  {plan.chosenResource.title}
                </a>
              ) : (
                <button className="resource-shortcut" onClick={roadmap}>
                  Find what you need <ChevronRight size={17} />
                </button>
              ))}
            <div className="launch-session">
              {scheduled && scheduled <= yearCheckpointDate(startDate, 12) && (
                <span>
                  {scheduled === today ? 'Today' : formatDate(scheduled, true)} · {quick!.cue}
                </span>
              )}
              {index < 0 && (
                <small>Try it early. Your weekly tally begins {formatDate(startDate, true)}.</small>
              )}
              <button disabled={busy} className="magic" onClick={() => startSession(restart)}>
                <Play fill="currentColor" size={18} /> {restart ? 'Try a tiny step' : 'Start session'} ·{' '}
                {restart ? Math.min(2, minutes) : minutes} min
              </button>
              <button className="tiny-session" disabled={busy} onClick={() => startSession(!restart)}>
                <Sprout size={19} />
                {restart ? 'Do the full session' : 'Try a tiny step'} ·{' '}
                {restart ? minutes : Math.min(2, minutes)} min
              </button>
            </div>
          </>
        )}
        <div className="mission-links">
          <button onClick={roadmap}>
            View my steps <ChevronRight size={16} />
          </button>
          {!closed && (
            <button onClick={reminders}>
              <CalendarPlus size={16} /> Add to calendar
            </button>
          )}
        </div>
      </div>
      <div className="weekly-main">
        {plan.goal && plan.goal.kind !== 'once' && (
          <GoalMeter
            goal={plan.goal}
            values={companion.tallies ?? []}
            index={index}
            start={startDate}
            today={today}
            minutesPerWeek={intake.minutesPerWeek}
            busy={busy}
            update={(week, amount) => {
              if (active.current) return;
              if (amount > 0 && week === index && (!current || !attempted(current))) {
                if (!current) track('week_checked');
                track('week_attempt');
                if (missed) track('week_return');
              }
              update(logUnits(plan, startDate, week, amount, today));
              setError('');
            }}
          />
        )}
        <div className="week-report">
          {closed ? (
            <>
              <h2>{finite ? 'You reached your finish' : 'Your year in review'}</h2>
              <p>
                {tried ? 'You made a first attempt. ' : ''}You reported an attempt in {wins.length}{' '}
                {wins.length === 1 ? 'week' : 'weeks'}
                {stages ? ' and reached ' + met.length + ' of ' + stages.length + ' checkpoints' : ''}.
              </p>
              {stages && met.length > 0 && (
                <p>
                  Your highlights ·{' '}
                  {stages
                    .slice(0, met.length)
                    .map((s) => s.title)
                    .join(' · ')}
                </p>
              )}
              <p>{plan.reflection}</p>
            </>
          ) : (
            <>
              <span className="chapter">
                {index < 0
                  ? 'Starts ' + formatDate(startDate)
                  : 'Week ' + (index + 1) + ' · ' + formatDate(addDays(startDate, index * 7), true)}
              </span>
              <h2>
                {index < 0
                  ? 'Ready when you are'
                  : missed
                    ? 'Welcome back. Start here.'
                    : current && attempted(current)
                      ? current.outcome === 'little'
                        ? 'Small steps matter.'
                        : counted
                          ? 'Progress saved!'
                          : 'That counts. Keep going!'
                      : current
                        ? 'Let’s make this easier.'
                        : 'How’s it going?'}
              </h2>
              {index >= 0 && (
                <div
                  className="pulse"
                  role="group"
                  aria-label="How much of the activity did you try this week?"
                >
                  {outcomes.map((outcome, i) =>
                    counted && outcome === 'full' ? null : (
                      <button
                        key={outcome}
                        disabled={busy}
                        onClick={() => report(outcome)}
                        aria-pressed={current?.outcome === outcome}
                      >
                        {labels[i]}
                      </button>
                    ),
                  )}
                </div>
              )}
              {(restart || current?.outcome === 'little') && (
                <p className="weekly-focus" aria-live="polite">
                  {plan.obstaclePlan}
                </p>
              )}
              {current?.outcome === 'change' && !current.suggestion && (
                <p className="weekly-focus" aria-live="polite">
                  {focus}
                </p>
              )}
              {current?.suggestion && (
                <p className="weekly-focus" aria-live="polite">
                  {current.suggestion}
                </p>
              )}
              {quick &&
                !reached &&
                (restart || current?.outcome === 'change' || current?.outcome === 'little') && (
                  <Link className="resource-shortcut" href="/quick?edit=1">
                    Adjust my schedule and keep my progress <ChevronRight size={16} />
                  </Link>
                )}
              {current && !attempted(current) && !current.suggestion && (
                <details>
                  <summary>Rethink this step with Pal</summary>
                  <p>
                    Choose what got in the way. Pal shares your current goal, step, time and obstacle with
                    OpenAI.
                  </p>
                  <div className="pulse">
                    {(Object.keys(obstacles) as (keyof typeof obstacles)[]).map((k) => (
                      <button key={k} disabled={busy} onClick={() => rethink(k)}>
                        {obstacles[k]}
                      </button>
                    ))}
                  </div>
                  <p role="status">{busy ? 'Thinking…' : error}</p>
                </details>
              )}
            </>
          )}
          {finite && index >= 0 && (
            <button
              className="quiet"
              disabled={busy}
              onClick={() => update({ ...companion, finished: !closed })}
            >
              {closed ? 'Reopen my project' : 'I finished my project'}
            </button>
          )}
          {!!weeks.length && (
            <details className="history">
              <summary>My check-ins · {weeks.length}</summary>
              {weeks
                .slice()
                .reverse()
                .map((w) => (
                  <p key={w.day}>
                    {formatDate(w.day, true)} ·{' '}
                    {w.viaMeter ? 'Logged progress' : labels[outcomes.indexOf(w.outcome)]}
                    {w.suggestion && ' · ' + w.suggestion}
                  </p>
                ))}
            </details>
          )}
        </div>
      </div>
    </section>
  );
}
