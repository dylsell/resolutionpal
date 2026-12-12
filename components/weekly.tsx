import { useEffect, useRef, useState } from 'react';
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
}: {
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
  const missed = last && index - weekOf(startDate, last.day) > 1;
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
  if (closed) badges.push(['gift', 'Looked back']);
  const selected = badges.find(([item]) => item === companion.pin)?.[0] ?? badges.at(-1)?.[0];
  const job = plan.firstWeek.find((_, i) => !practice?.completed.includes(i));
  const lastOutcome = plan.yearProgress?.checkIns.at(-1)?.outcome;
  const next =
    (lastOutcome === 'change' ? stage?.adjustment : stage?.nextAttempt) ??
    plan.weeklyRoutine[0]?.action ??
    plan.minimumVersion;
  const focus =
    current?.suggestion ??
    (current?.outcome === 'stuck' || missed
      ? plan.minimumVersion
      : current?.outcome === 'change'
        ? (stage?.adjustment ?? plan.obstaclePlan)
        : current?.outcome === 'little'
          ? plan.obstaclePlan
          : current?.outcome === 'full'
            ? next
            : job && (index <= 0 || !tried)
              ? job.title
              : next);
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
      <div className="trophies">
        <div className="prize" key={badges.length}>
          <Pal
            mood={busy ? 'think' : closed ? 'win' : current && attempted(current) ? 'cheer' : 'listen'}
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
      <div className="weekly-main">
        {plan.goal && plan.goal.kind !== 'once' && (
          <GoalMeter
            goal={plan.goal}
            values={companion.tallies ?? []}
            index={index}
            start={startDate}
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
            <p className="weekly-focus" aria-live="polite">
              <b>
                {current?.suggestion
                  ? 'New approach'
                  : current?.outcome === 'stuck' || missed
                    ? 'Smallest move'
                    : 'Next up'}{' '}
                ·{' '}
              </b>
              {focus}
            </p>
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
    </section>
  );
}
