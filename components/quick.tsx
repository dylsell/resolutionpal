'use client';

import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Dices,
  Flag,
  Lightbulb,
  Pencil,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { track } from '@/lib/client';
import { localDate, addDays, formatDate, nextJanuaryFirst } from '@/lib/dates';
import { ACTIVE_WEEKS, keepHistory, goalProgress } from '@/lib/goal';
import { hasQuizDraft, newJourney, persistJourney, useJourney } from '@/lib/journey';
import {
  buildQuickPlan,
  isQuickInput,
  quickActivities,
  quickCues,
  quickMinutes,
  quickObstacles,
  suggestActivities,
  type QuickInput,
} from '@/lib/quick-plan';
import { objects, topics, weekOf } from '@/lib/workshop';
import type { SavedJourney } from '@/lib/types';
import { Header } from './header';
import { Pal, Toy } from './pal';
import s from './quick.module.css';

const ideas = quickActivities.flat();
const dayLabels = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const days = [1, 2, 3, 4, 5, 6, 0];
const scenarios = [
  'Your free time just shrank to two minutes.',
  'You’re worn out and nearly ready for bed.',
  'You’ve already missed your usual cue.',
  'This is starting to feel like a chore.',
];
function randomIdea(previous?: number) {
  if (previous === undefined) return Math.floor(Math.random() * ideas.length);
  return (previous + 1 + Math.floor(Math.random() * (ideas.length - 1))) % ideas.length;
}

function initialState(saved: SavedJourney) {
  const params = new URLSearchParams(window.location.search);
  const topic = params.get('topic');
  const idea = params.get('idea');
  const direct = idea && /^\d+$/.test(idea) && ideas[Number(idea)] ? Number(idea) : undefined;
  const filter = topic && /^[0-5]$/.test(topic) ? Number(topic) : undefined;
  const restore = direct === undefined && filter === undefined && !params.has('shuffle');
  const existing = restore ? (saved.quick ?? saved.quickDraft?.input) : undefined;
  const stale = !!(existing && !saved.plan && existing.startDate < localDate());
  const activity = existing?.activity ?? (direct !== undefined ? ideas[direct].label : '');
  const input: QuickInput = existing ?? {
    activity,
    minutes: direct === 10 ? 15 : 10,
    days: direct === 10 ? 1 : 3,
    weekdays: direct === 10 ? [0] : [1, 3, 5],
    startDate: localDate(),
    cue: direct === 6 ? quickCues[0] : direct === 10 ? quickCues[1] : quickCues[3],
    obstacle: quickObstacles[0],
  };
  return {
    input: stale ? { ...input, startDate: localDate() } : input,
    filter:
      filter ??
      (activity ? quickActivities.findIndex((group) => group.some((a) => a.label === activity)) : -1),
    shuffle: params.has('shuffle') ? randomIdea() : undefined,
    step: stale ? 2 : existing && !saved.quick ? saved.quickDraft!.step : activity ? 2 : 1,
  };
}

export default function Quick() {
  const { journey, storageWarning, clear } = useJourney();
  return (
    <>
      <Header minimal />
      {journey ? (
        <Builder saved={journey} warning={storageWarning} clear={clear} />
      ) : (
        <main id="main-content" className="loading-shell">
          Opening your planner…
        </main>
      )}
    </>
  );
}

function Builder({ saved, warning, clear }: { saved: SavedJourney; warning: string; clear: () => void }) {
  const router = useRouter();
  const [initial] = useState(() => initialState(saved));
  const [input, setInput] = useState(initial.input);
  const [custom, setCustom] = useState(initial.filter === -1 ? input.activity : '');
  const [editTiny, setEditTiny] = useState(false);
  const suggestions = suggestActivities(custom);
  const [ownCue, setOwnCue] = useState(!quickCues.includes(input.cue));
  const [step, setStep] = useState(initial.step);
  const [filter, setFilter] = useState(initial.filter);
  const [shuffle, setShuffle] = useState(initial.shuffle);
  const [message, setMessage] = useState(warning);
  const started = useRef(false);
  const leaving = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const chosen = input.weekdays ?? days.slice(0, input.days);
  const { activity, minutes, startDate, obstacle } = input;
  const valid = isQuickInput(input);
  const preview = valid ? buildQuickPlan(input).plan : undefined;
  const idea = shuffle === undefined ? undefined : ideas[shuffle];
  const preselected = filter >= 0 || !!idea;
  const weeks = input.weeks ?? ACTIVE_WEEKS;
  const copy =
    step === 1
      ? idea
        ? 'How about this one?'
        : filter >= 0
          ? 'Which sounds like fun?'
          : 'What would you like to do?'
      : step === 2
        ? 'Make it fit your week.'
        : 'What’s your backup?';
  const today = localDate();
  const weeklyMinutes = minutes * chosen.length;
  const anchor = startDate > today ? startDate : today;
  const firstDate = Array.from({ length: 7 }, (_, d) => addDays(anchor, d)).find((date) =>
    chosen.includes(new Date(date + 'T12:00').getDay()),
  );
  const selectedTopic = quickActivities.findIndex((group) => group.some((a) => a.label === activity));
  const editing = !!saved.plan;
  const hasHistory =
    saved.plan &&
    (saved.plan.firstWeekProgress ||
      saved.plan.companion?.weeks?.length ||
      saved.plan.companion?.tallies?.length ||
      saved.plan.yearProgress?.checkIns.length);
  const keepProgress =
    saved.quick && activity === saved.quick.activity && startDate === saved.quick.startDate;
  const goal = saved.plan?.goal;
  const currentWeek = weekOf(startDate, today);
  const previous = saved.plan?.companion?.tallies ?? [];
  const earned = keepProgress && goal?.kind === 'weeks' ? goalProgress(goal, previous) : 0;
  const thisWeek = previous.find((t) => t.week === currentWeek);
  const daysLeft =
    currentWeek >= 0
      ? (Date.parse(addDays(startDate, (currentWeek + 1) * 7)) - Date.parse(today)) / 86400000
      : 7;
  const needed = (thisWeek?.sessions ?? input.days) - (thisWeek?.amount ?? 0);
  const earnedThisWeek =
    thisWeek && goal?.kind === 'weeks' && thisWeek.amount >= (thisWeek.sessions ?? goal.sessions);
  const skipCurrent = earnedThisWeek || needed > daysLeft - Number(saved.plan?.lastSessionDay === today);
  const openWeeks = keepProgress ? Math.max(0, 52 - Math.max(currentWeek, 0) - Number(skipCurrent)) : 52;
  const available = earned + openWeeks;
  const remaining = Math.max(0, weeks - earned);
  const hours = Math.round((weeklyMinutes * remaining) / 6) / 10;
  const continuing = keepProgress && (earned > 0 || currentWeek > 0 || !!hasHistory);
  const slack = available - weeks;
  const projection =
    slack < 0
      ? `You can fit up to ${available} ${available === 1 ? 'week' : 'weeks'} this year. Adjust your target to leave time for breaks.`
      : slack === 0
        ? 'There’s no room for breaks at this target.'
        : `Your plan leaves room for ${slack} ${slack === 1 ? 'week' : 'weeks'} off.`;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step, preselected]);
  useEffect(() => {
    if (leaving.current || editing || (step !== 2 && step !== 3) || !isQuickInput(input)) return;
    if (!started.current && !saved.quickDraft) {
      track('quick_start');
      started.current = true;
    }
    if (location.search) window.history.replaceState(null, '', '/quick');
    const persisted = persistJourney({
      ...saved,
      updatedAt: new Date().toISOString(),
      quickDraft: { input, step },
    });
    if (!persisted) setMessage('Keep this tab open. This browser can’t save your draft.');
  }, [step, input, saved, editing]);

  function patch(changes: Partial<QuickInput>) {
    setInput((current) => ({ ...current, ...changes }));
  }
  function select(label: string) {
    patch({ activity: label, ...(label !== activity && { reason: '', tiny: undefined }) });
    setStep(2);
  }
  function back() {
    if (step > 1) setStep(step - 1);
    else if (preselected) {
      setFilter(-1);
      setShuffle(undefined);
    } else router.push(editing ? '/plan' : '/');
  }
  function finish() {
    if (!valid) return;
    if (
      editing &&
      !keepProgress &&
      !confirm(
        hasHistory
          ? 'Changing your activity or start date starts a new record. Replace this plan and its progress?'
          : 'Replace your saved plan with this one?',
      )
    )
      return;
    if (!editing && hasQuizDraft(saved) && !confirm('Save this plan and replace your unfinished quiz?'))
      return;
    const { plan, intake } = buildQuickPlan(input);
    if (keepProgress && saved.plan) {
      plan.companion = saved.plan.companion;
      if (goal?.kind === 'weeks' && (goal.minutes !== minutes || goal.sessions !== input.days)) {
        plan.companion = { ...plan.companion, tallies: keepHistory(previous, goal, currentWeek) };
      }
      plan.yearProgress = saved.plan.yearProgress;
      plan.firstWeekProgress = saved.plan.firstWeekProgress;
      plan.lastSessionDay = saved.plan.lastSessionDay;
    }
    leaving.current = true;
    persistJourney({ ...newJourney(), intake, plan, quick: input });
    if (!keepProgress) track('quick_saved');
    router.replace('/plan');
  }
  return (
    <main id="main-content" className={s.page}>
      <div className={s.top}>
        <button onClick={back}>
          <ArrowLeft size={18} />
          Back
        </button>
        <ol aria-label="Build a plan">
          {['Activity', 'Your week', 'Backup'].map((label, i) => (
            <li key={label} aria-current={step === i + 1 ? 'step' : undefined} data-active={step > i}>
              <span>{step > i + 1 ? <Check size={15} /> : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
        <Link href={editing ? '/plan' : '/'}>{editing ? 'Cancel' : 'Home'}</Link>
      </div>
      <div className={s.studio}>
        <section className={s.sheet} key={step}>
          <h1 ref={heading} tabIndex={-1}>
            {copy}
          </h1>
          {step === 1 ? (
            <>
              {!preselected ? (
                <>
                  <p>Pick a direction or name a habit you’d enjoy repeating.</p>
                  <div className={s.grid}>
                    {topics.slice(0, 6).map((t, i) => (
                      <button key={t} className={'tone-' + i} onClick={() => setFilter(i)}>
                        <Toy name={objects[i]} />
                        {t}
                      </button>
                    ))}
                  </div>
                </>
              ) : idea ? (
                <div key={shuffle} className={s.surprise} aria-live="polite">
                  <Toy name={objects[Math.floor(shuffle! / 3)]} />
                  <h2>{idea.label}</h2>
                  <p>{idea.why}</p>
                  <button className="magic" onClick={() => select(idea.label)}>
                    Use this idea <ArrowRight size={20} />
                  </button>
                </div>
              ) : (
                <div className={s.ideas}>
                  {quickActivities[filter].map((a) => (
                    <button key={a.label} onClick={() => select(a.label)}>
                      <span>
                        <b>{a.label}</b>
                        {a.first}
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
                </div>
              )}
              <button className={s.shuffle} onClick={() => setShuffle(randomIdea(shuffle))}>
                <Dices size={19} />
                {idea ? 'Surprise me again' : 'Surprise me'}
              </button>
              <form
                className={s.write}
                onSubmit={(e) => {
                  e.preventDefault();
                  select(custom.trim());
                }}
              >
                <label htmlFor="activity">Or write your own action</label>
                <div>
                  <input
                    id="activity"
                    placeholder="Practice guitar, write poetry…"
                    maxLength={46}
                    required
                    value={custom}
                    onChange={(e) => setCustom(e.target.value)}
                  />
                  <button type="submit" disabled={custom.trim().length < 2} aria-label="Use my action">
                    <ArrowRight />
                  </button>
                </div>
                {suggestions.length ? (
                  <aside className={s.suggest}>
                    <small>Want a more specific starting point?</small>
                    {suggestions.map((label) => (
                      <button type="button" key={label} onClick={() => select(label)}>
                        {label}
                      </button>
                    ))}
                  </aside>
                ) : (
                  <small>Choose something you can do in one sitting. Try “walk the dog” for “get fit.”</small>
                )}
              </form>
            </>
          ) : step === 2 ? (
            <>
              <button className={s.pencil} onClick={() => setStep(1)}>
                <Toy name={objects[selectedTopic] ?? 'star'} />
                {activity}
                <Pencil size={16} />
              </button>
              <fieldset>
                <legend>Minutes per session</legend>
                <div className={s.segment}>
                  {quickMinutes.map((m) => (
                    <button key={m} aria-pressed={m === minutes} onClick={() => patch({ minutes: m })}>
                      {m}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>Which days could work?</legend>
                <div className={s.segment}>
                  {days.map((d) => (
                    <button
                      key={d}
                      aria-label={dayLabels[d]}
                      aria-pressed={chosen.includes(d)}
                      onClick={() => {
                        const picked = days.filter((v) =>
                          v === d ? !chosen.includes(v) : chosen.includes(v),
                        );
                        patch({ weekdays: picked, days: picked.length });
                      }}
                    >
                      {dayLabels[d].slice(0, 2)}
                    </button>
                  ))}
                </div>
                <small role="status">
                  {chosen.length
                    ? weeklyMinutes +
                      ' min a week · ' +
                      hours +
                      (hours === 1 ? ' hour over ' : ' hours over ') +
                      remaining +
                      (continuing ? ' more' : '') +
                      (remaining === 1 ? ' week' : ' weeks')
                    : 'Pick at least one day.'}
                </small>
              </fieldset>
              <details className={s.buffer} open={weeks > available || undefined}>
                <summary>
                  {weeks} of 52 weeks ·{' '}
                  {slack < 0 ? 'Adjust target' : slack + (slack === 1 ? ' week' : ' weeks') + ' off'}
                </summary>
                <label>
                  Weeks to aim for
                  <input
                    type="range"
                    min={Math.max(1, earned)}
                    max={52}
                    value={weeks}
                    onChange={(e) => patch({ weeks: Number(e.target.value) })}
                  />
                </label>
                <small>
                  {currentWeek > 0 && keepProgress
                    ? earned + ' earned · ' + openWeeks + ' weeks still open'
                    : 'Leave room for travel, illness or a break.'}
                </small>
                {available > earned && available < weeks && (
                  <button
                    onClick={() =>
                      patch({
                        weeks: Math.max(earned + 1, Math.floor(earned + (openWeeks * ACTIVE_WEEKS) / 52)),
                      })
                    }
                  >
                    Fit the time left in my year
                  </button>
                )}
              </details>
              <div className={s.pair}>
                <label>
                  My cue
                  <select
                    value={ownCue ? 'other' : input.cue}
                    onChange={(e) => {
                      setOwnCue(e.target.value === 'other');
                      patch({ cue: e.target.value === 'other' ? '' : e.target.value });
                    }}
                  >
                    {quickCues.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                    <option value="other">My own cue…</option>
                  </select>
                </label>
                <label>
                  Start date
                  <input
                    type="date"
                    value={startDate}
                    min={
                      saved.quick?.startDate && saved.quick.startDate < today ? saved.quick.startDate : today
                    }
                    max="2100-12-31"
                    onChange={(e) => patch({ startDate: e.target.value })}
                  />
                </label>
              </div>
              {ownCue && (
                <input
                  aria-label="My own cue"
                  placeholder="After I put the kids to bed"
                  maxLength={60}
                  value={input.cue}
                  onChange={(e) => patch({ cue: e.target.value })}
                />
              )}
              <div className={s.dates}>
                {[
                  [today, 'Today'],
                  [addDays(today, 1), 'Tomorrow'],
                  [nextJanuaryFirst(), 'Jan 1'],
                ]
                  .filter(([d], i, a) => a.findIndex((v) => v[0] === d) === i)
                  .map(([d, name]) => (
                    <button key={d} aria-pressed={startDate === d} onClick={() => patch({ startDate: d })}>
                      {name}
                    </button>
                  ))}
              </div>
              <button
                className="magic"
                onClick={() => setStep(3)}
                disabled={!valid || (startDate < today && startDate !== saved.quick?.startDate)}
              >
                Test my plan <ArrowRight size={21} />
              </button>
              {startDate < today && startDate !== saved.quick?.startDate && (
                <small>Pick today or a future date.</small>
              )}
            </>
          ) : (
            <>
              <p>What’s most likely to throw you off?</p>
              <div className={s.obstacles}>
                {quickObstacles.map((o) => (
                  <button
                    key={o}
                    aria-pressed={o === obstacle}
                    onClick={() => {
                      patch({ obstacle: o });
                      setEditTiny(false);
                    }}
                  >
                    {o}
                  </button>
                ))}
              </div>
              <div className={s.backup} aria-live="polite" key={obstacle}>
                <b>
                  <ShieldCheck size={20} /> {scenarios[quickObstacles.indexOf(obstacle)]}
                </b>
                {editTiny ? (
                  <label>
                    My two-minute step
                    <input
                      autoFocus
                      maxLength={140}
                      value={input.tiny ?? ''}
                      onChange={(e) => patch({ tiny: e.target.value })}
                    />
                    <button
                      onClick={() => {
                        patch({ tiny: undefined });
                        setEditTiny(false);
                      }}
                    >
                      Use Pal’s idea
                    </button>
                  </label>
                ) : (
                  <p>
                    {preview?.minimumVersion}
                    <button
                      onClick={() => {
                        patch({ tiny: preview?.minimumVersion });
                        setEditTiny(true);
                      }}
                    >
                      <Pencil size={13} />
                      Edit
                    </button>
                  </p>
                )}
                <p>{preview?.obstaclePlan}</p>
              </div>
              <label>
                Why this matters to me <small>(optional)</small>
                <input
                  placeholder="I want to…"
                  maxLength={180}
                  value={input.reason ?? ''}
                  onChange={(e) => patch({ reason: e.target.value })}
                />
              </label>
              <div className={s.final}>
                <b>My resolution</b>
                <p>{preview?.resolution}</p>
              </div>
              {hasHistory && (
                <small>
                  {keepProgress
                    ? 'Past weeks keep their original targets. This week’s logged days carry over.'
                    : 'A new activity or start date resets your progress. Go back to keep the original.'}
                </small>
              )}
              <button className="magic" disabled={!valid} onClick={finish}>
                {editing ? 'Save changes' : 'Save my resolution'} <ArrowRight size={21} />
              </button>
            </>
          )}
        </section>
        <aside className={s.note}>
          <Pal
            mood={step === 1 ? 'think' : step === 2 ? 'listen' : 'cheer'}
            pin={step === 3 ? 'star' : undefined}
          />
          {step === 1 ? (
            <>
              <h2>Have a bigger goal?</h2>
              <p>
                Finishing a project, aiming for a number, or still deciding? I’ll ask 12–20 questions and
                build a plan around your answers.
              </p>
              <Link href={editing ? '/start?edit=1' : '/start'}>
                <Sparkles size={17} /> Take the AI quiz
              </Link>
            </>
          ) : (
            <>
              <div className={s.ticket}>
                <b>
                  <Flag size={16} />{' '}
                  {step === 2 ? 'Your year' : continuing ? 'Your next session' : 'Your first session'}
                </b>
                <h2>{step === 2 || continuing ? activity : preview?.firstWeek[0].title}</h2>
                <p>
                  {step === 2
                    ? (preview?.resolution ?? 'Choose your schedule to see your plan.')
                    : continuing
                      ? preview?.yearPath?.stages[0].nextAttempt
                      : preview?.firstSession?.steps[0]}
                </p>
                {firstDate && (
                  <strong>
                    <CalendarDays size={17} />{' '}
                    {step === 2 ? (continuing ? 'Up next · ' : 'First session · ') : ''}
                    {formatDate(firstDate, true)} · {minutes} min
                  </strong>
                )}
              </div>
              <p>
                <Lightbulb size={18} />{' '}
                {step === 2
                  ? projection
                  : 'Even a tiny attempt goes in your history. Only full days count toward the target.'}
              </p>
            </>
          )}
        </aside>
      </div>
      <div className={s.foot}>
        {message || warning ? (
          <span role="status">{message || warning}</span>
        ) : (
          <span>Quick plans are built in this browser. No AI required.</span>
        )}
        {!editing && (step > 1 || saved.quickDraft) && (
          <button
            onClick={() => {
              if (confirm('Clear your saved drafts, including any unfinished quiz?')) {
                leaving.current = true;
                clear();
                track('clear');
                router.replace('/');
              }
            }}
          >
            Clear draft
          </button>
        )}
      </div>
    </main>
  );
}
