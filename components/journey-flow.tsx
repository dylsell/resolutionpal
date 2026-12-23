'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, ChevronRight, NotebookPen, Pencil, Sparkles } from 'lucide-react';
import { useJourney } from '@/lib/journey';
import { addDays, formatDate, localDate, nextJanuaryFirst } from '@/lib/dates';
import { postApi, track } from '@/lib/client';
import {
  answers,
  planContext,
  changeAnswer,
  deepen,
  chosenGoal,
  fromLegacy,
  objects,
  requestPlan,
  savePitch,
  topics,
  written,
  chosenVision,
  chosenFocus,
  openAt,
  budgetAfter,
  MIN_DISCOVERY,
  MAX_DISCOVERY,
  type ObjectId,
  type TurnResponse,
  type Workshop,
} from '@/lib/workshop';
import {
  normalizeResourceArea,
  normalizeResourceQuery,
  safeResourceUrl,
  type ResourceResult,
} from '@/lib/resources';
import type { ResolutionPlan } from '@/lib/types';
import { quickActivities } from '@/lib/quick-plan';
import { cadence } from '@/lib/goal';
import OpenAnswer from './open-answer';
import { GoalCard } from './goal-card';
import type { QuestionDimension } from '@/lib/quiz';
import { Header } from './header';
import { Shelf, Toy } from './pal';

const chapters: Partial<Record<QuestionDimension, string>> = {
  outcome: 'Find your activity',
  role: 'Your work',
  skill: 'Name the skill',
  application: 'Put it to use',
  enjoyment: 'What draws you in',
  personal_value: 'Your reason',
  experience: 'Your starting point',
  vision: 'Picture your year',
  checkpoint: 'Your first month',
  variety: 'Keep it interesting',
  horizon: 'Choose your target',
  progress: 'What to remember',
  support: 'Your accountability style',
  commitment: 'Your real week',
  budget: 'Your spending limit',
  method: 'Make it possible',
  cue: 'Find your rhythm',
  friction: 'Spot the obstacle',
  recovery: 'Plan your comeback',
  adaptation: 'Keep it working',
  resources: 'What you’ll need',
  setting: 'Where it works',
};

function dates() {
  const now = new Date(),
    today = localDate(now);
  return [
    ...new Map([
      [today, 'Today'],
      [addDays(today, 1), 'Tomorrow'],
      [addDays(today, (8 - now.getDay()) % 7 || 7), 'Next Monday'],
      [nextJanuaryFirst(now), 'January 1'],
    ]),
  ];
}

export default function JourneyFlow() {
  const router = useRouter();
  const { journey, update, storageWarning } = useJourney();
  const [editing, setEditing] = useState<boolean>();
  const [busy, setBusy] = useState<'next' | 'plan'>();
  const [error, setError] = useState('');
  const [revealed, pull] = useState<string>();
  const [lookup, setLookup] = useState(false);
  const [query, setQuery] = useState<string>();
  const [scope, setScope] = useState<'anywhere' | 'nearby'>();
  const [area, setArea] = useState('');
  const [customDate, setCustomDate] = useState('');
  const active = useRef<AbortController | null>(null);
  const loaded = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const w = journey?.workshop ?? fromLegacy(journey?.adaptive);
  const { position: i, turns, page, minutes, date, ready } = w;
  const timeAt = budgetAfter(w);
  const t = turns[i];
  const resource = ready?.resource;
  const nearby = (scope ?? resource?.scope ?? 'nearby') === 'nearby';
  const review = page === 'review',
    time = page === 'time' || (busy === 'next' && turns.length === timeAt && i === timeAt - 1 && !!minutes),
    calendar = page === 'date';
  const number = time ? timeAt + 1 : calendar ? turns.length + 2 : i + 1 + Number(i >= timeAt);
  const pending = t.answer && !turns[i + 1] && !ready;
  const isNew = !journey?.plan;
  const opening = !journey || editing === undefined || (!isNew && !editing);
  const key = page + '-' + i;

  useEffect(() => {
    setEditing(new URLSearchParams(location.search).has('edit'));
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, []);
  useEffect(() => {
    if (!isNew && editing === false) router.replace('/plan');
  }, [isNew, editing, router]);
  useEffect(() => {
    if (opening || loaded.current) return;
    loaded.current = true;
    const params = new URLSearchParams(location.search);
    const topic = params.get('topic');
    const idea = params.get('idea');
    if (!isNew || turns[0].answer) return;
    const example = idea && /^\d{1,2}$/.test(idea) && quickActivities.flat()[Number(idea)]?.label;
    if (example) {
      window.history.replaceState(null, '', '/start');
      pick(example, 'written');
    } else if (topic && /^[0-6]$/.test(topic)) {
      window.history.replaceState(null, '', '/start');
      pick(topics[Number(topic)]);
    }
  }, [opening]);
  useEffect(() => {
    if (!opening) heading.current?.focus({ preventScroll: true });
    if (!opening && !busy) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [key, opening, busy === 'plan']);

  function save(next: Workshop) {
    setError('');
    update((current) => ({ ...current, workshop: next }));
  }
  function stop() {
    active.current?.abort();
    active.current = null;
    setBusy(undefined);
  }
  async function run(kind: 'next' | 'plan', action: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(kind);
    setError('');
    try {
      await action(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : 'Try again with your saved answers.');
    } finally {
      if (controller === active.current) {
        active.current = null;
        setBusy(undefined);
      }
    }
  }
  function advance(next: Workshop) {
    save(next);
    if (
      next.page !== 'answer' ||
      next.ready ||
      !next.turns[next.position].answer ||
      next.turns[next.position + 1]
    )
      return;
    const completed = answers(next.turns);
    void run('next', async (signal) => {
      const result = await postApi<TurnResponse>(
        '/api/question',
        {
          workshop: true,
          answers: completed,
          guided: next.guided,
          focus: chosenFocus(next.turns),
          ambitionFirst: next.ambitionFirst,
          vision: chosenVision(next.turns),
          goal: chosenGoal(next.turns),
          facts: next.turns.at(-1)?.facts,
          minutesPerWeek: next.minutes,
          requestId: crypto.randomUUID(),
        },
        signal,
      );
      if (signal.aborted) return;
      if (result.ready && completed.length >= MIN_DISCOVERY) {
        setScope(undefined);
        setQuery(undefined);
        setLookup(false);
        setArea('');
        save({ ...next, ready: result, page: 'date' });
      } else if (!result.ready && result.question?.options?.length >= 2 && completed.length < MAX_DISCOVERY) {
        save({ ...next, position: next.turns.length, turns: [...next.turns, result.question] });
      } else throw new Error('Pal lost the thread. Please try again.');
    });
  }
  function pick(value: string, source?: 'written') {
    if (active.current) return;
    if (!i && !t.answer) track('start');
    advance(changeAnswer(w, value, source));
  }
  function chooseTime(value: number) {
    if ((minutes === value || !minutes) && turns[timeAt]) {
      save({ ...w, minutes: value, page: 'answer', position: timeAt });
      return;
    }
    const prefix = turns.slice(0, timeAt);
    advance({
      guided: w.guided,
      ambitionFirst: w.ambitionFirst,
      turns: prefix,
      position: prefix.length - 1,
      minutes: value,
      page: 'answer',
    });
  }
  function chooseDate(value: string) {
    if (!date) track('interview_complete');
    save({ ...w, date: value, page: 'review' });
  }
  function back() {
    if (review) save({ ...w, page: 'date' });
    else if (calendar) save({ ...w, position: turns.length - 1, page: 'answer' });
    else if (time) save({ ...w, page: 'answer', position: timeAt - 1 });
    else if (i === timeAt && minutes) save({ ...w, page: 'time' });
    else if (i > 0) save({ ...w, position: i - 1 });
    else router.push('/');
  }
  function build() {
    if (!ready || !minutes || !date) return;
    const phrase = lookup ? normalizeResourceQuery(query ?? resource?.query ?? '') : null;
    const city = lookup && nearby ? normalizeResourceArea(area) : undefined;
    if (lookup && (!phrase || (nearby && !city))) {
      setError('Check your search terms and add a city for a nearby search, or uncheck “Find it for me”.');
      return;
    }
    if (
      !isNew &&
      journey?.plan?.companion?.accepted !== false &&
      !confirm('Replace the saved resolution and its progress with a new plan?')
    )
      return;
    void run('plan', async (signal) => {
      const [result, match] = await Promise.all([
        postApi<{ plan: ResolutionPlan }>(
          '/api/plan',
          { ...requestPlan(w), resourceHint: resource?.query },
          signal,
        ),
        phrase
          ? postApi<{ resources: ResourceResult[] }>(
              '/api/resources',
              { query: phrase, area: city, requestId: crypto.randomUUID() },
              signal,
            )
              .then((data) => data.resources.find((r) => safeResourceUrl(r.sourceUrl)))
              .catch(() => undefined)
          : undefined,
      ]);
      if (signal.aborted) return;
      if (!result?.plan?.firstWeek?.length)
        throw new Error('Pal couldn’t finish that plan. Try again with your saved answers.');
      // Only the public lookup receives the area. Keep an editable search on
      // the plan when there was no verified match, without storing the area.
      const plan: ResolutionPlan = { ...result.plan };
      if (phrase) {
        plan.resourceBrief = {
          ...(plan.resourceBrief ??
            resource ?? {
              title: nearby ? 'Find a place nearby' : 'Find what you need',
              purpose: 'Try your search again and check current costs and availability.',
            }),
          scope: nearby ? 'nearby' : 'anywhere',
          query: phrase,
        };
        if (match) plan.chosenResource = match;
      }
      update((current) => savePitch(current, w, plan));
      track('plan_complete');
      setEditing(false);
    });
  }
  if (opening)
    return (
      <>
        <Header minimal />
        <main className="loading-shell" id="main-content">
          <Toy name="hat" />
          Opening the workshop…
        </main>
      </>
    );
  const question =
    busy === 'plan'
      ? 'Putting your year together…'
      : review
        ? 'Ready for your resolution?'
        : time
          ? 'How much time can you give this each week?'
          : calendar
            ? 'When should we start?'
            : t.question;
  const said = review
    ? 'I’ll turn your choices into a resolution, a first step and instructions for your AI agent.'
    : calendar
      ? ready?.reaction
      : time
        ? 'A regular week, even with the laundry and the late meetings.'
        : t.reaction;
  const hasHat = t.hatIdea && (revealed === t.question || t.answer === t.hatIdea);
  const entries = turns.slice(0, page === 'answer' ? i + 1 : time ? timeAt : turns.length);
  const prior = page === 'answer' && !time ? turns.slice(0, i) : entries;
  const goal = chosenGoal(prior);
  const vision = chosenVision(prior);
  const focus = chosenFocus(time || review || calendar ? entries : turns.slice(0, i + 1));
  const freeReply = w.guided && openAt(turns, i) && !t.visions && !t.targets;
  const spark =
    focus?.subject ??
    focus?.role ??
    prior.findLast((a) => a.dimension === 'outcome')?.answer ??
    (prior[0]?.source && prior[0].answer);
  const why = prior.find((a) => a.dimension === 'enjoyment' || a.dimension === 'personal_value')?.answer;
  const constraints = prior
    .filter((a) => a.dimension === 'experience' || (vision && a.dimension === vision.prerequisite))
    .map((a) => a.answer);
  const draft = vision
    ? [!time && minutes && minutes + ' min/week', ...constraints]
    : [...new Set([focus?.role, focus?.application, focus?.reason ?? why])].filter(
        (value) => value !== spark,
      );
  const cue = entries.find((entry) => entry.dimension === 'cue')?.answer;
  const context = planContext(prior, focus);
  const props = new Set<ObjectId>();
  const topic = topics.indexOf(turns[0].answer ?? '');
  if (turns[0].answer) props.add(objects[topic] ?? 'star');
  entries.forEach((turn) => {
    if (turn.prop && props.size < 4) props.add(turn.prop);
  });
  const earned = entries.filter((e) => e.answer).length;
  const mood = busy
    ? 'think'
    : review
      ? 'win'
      : calendar || [3, 6, 9, 12, 15].includes(i)
        ? 'cheer'
        : 'listen';
  const pin = earned >= 9 ? 'star' : earned >= 6 ? 'target' : earned >= 3 ? 'heart' : undefined;
  return (
    <>
      <Header minimal />
      <main id="main-content" className="workroom">
        <div className="progress-line">
          <button disabled={!!busy} onClick={back}>
            <ArrowLeft size={19} /> Back
          </button>
          <div className="track" aria-hidden="true">
            <div
              style={{
                width:
                  (review ? 100 : calendar ? 95 : Math.min(70, number * 6) + Math.max(0, number - 11) * 2) +
                  '%',
              }}
            />
          </div>
          <span>{review ? 'All set!' : 'Question ' + number}</span>
        </div>
        <div className="bench">
          <aside className="partner">
            <div className="speech" role="status">
              {busy === 'next'
                ? 'Let me think about that…'
                : busy === 'plan'
                  ? 'A little ink, a few finishing touches…'
                  : (said ?? 'Let’s make this fit you.')}
            </div>
            <Shelf items={[...props]} mood={mood} pin={pin} />
            <div className="earned">
              {pin ? (
                <>
                  <Toy name={pin} />
                  {earned >= 9 ? 'Bright idea' : earned >= 6 ? 'On target' : 'First spark'} pin earned
                </>
              ) : (
                'Pal’s workshop'
              )}
            </div>
          </aside>
          <div className="question-box">
            <div className="chapter">
              <Sparkles size={17} />
              {busy === 'plan'
                ? 'The big reveal'
                : review
                  ? 'Your choices'
                  : calendar
                    ? 'One last tap'
                    : time
                      ? 'Your time'
                      : i === 0
                        ? 'Find your spark'
                        : (t.dimension && chapters[t.dimension]) || 'Find what fits'}
            </div>
            <h1 tabIndex={-1} ref={heading} id="prompt">
              {question}
            </h1>
            {w.ambitionFirst && !goal && (vision || spark) && !(freeReply && i <= 2) && busy !== 'plan' && (
              <div className="goal-card sketch">
                <Toy name={vision ? 'star' : 'heart'} />
                <div>
                  <span>
                    {vision
                      ? 'Your year'
                      : focus?.subject && focus.kind !== 'activity'
                        ? 'Your skill'
                        : focus?.role && !focus.subject
                          ? 'Your work'
                          : 'Your starting idea'}
                  </span>
                  <strong>{vision?.title ?? spark}</strong>
                  {draft.some(Boolean) && <small>{draft.filter(Boolean).join(' · ')}</small>}
                </div>
              </div>
            )}
            {goal && busy !== 'plan' && (
              <GoalCard goal={goal} vision={vision} compact={!review}>
                {review && focus && focus.kind !== 'activity' && (
                  <small>
                    <b>Where you’ll use it</b> ·{' '}
                    {[focus.role, focus.subject, focus.application].filter(Boolean).join(' · ')}
                  </small>
                )}
                {review && context.motivation && (
                  <small>
                    <b>Your why</b> · {context.motivation}
                  </small>
                )}
                {review && cue && (
                  <small>
                    <b>Your cue</b> · {cue}
                  </small>
                )}
                {review && context.recovery && (
                  <small>
                    <b>After a setback</b> · {context.recovery}
                  </small>
                )}
                {review && context.support && (
                  <small>
                    <b>Your agent</b> · {context.support}
                  </small>
                )}
              </GoalCard>
            )}
            {storageWarning && <p role="alert">{storageWarning}</p>}
            {error && (
              <div role="alert" className="notice error-notice">
                {error}
                {isNew && (
                  <p>
                    <Link
                      href={topic >= 0 && topic < 6 ? '/quick?topic=' + topic : '/quick'}
                      className="quiz-exit"
                    >
                      Build a plan without AI <ArrowRight size={16} />
                    </Link>
                  </p>
                )}
              </div>
            )}
            {busy === 'plan' ? (
              <div className="making">
                <div className="dots">✦ ✦ ✦</div>
              </div>
            ) : (
              <div key={key} className="answer-panel">
                {review ? (
                  <div className="review">
                    <p>
                      <strong>{minutes} minutes per week</strong> starting {formatDate(date!, true)}
                    </p>
                    {!w.guided && (
                      <div className="look">
                        <b>Want a more personal goal?</b>
                        <p>
                          Keep your opening answers and redo the rest with short replies or taps. Your plan
                          stays until you replace it.
                        </p>
                        <button
                          type="button"
                          className="pull"
                          disabled={!!busy}
                          onClick={() => {
                            setLookup(false);
                            setQuery(undefined);
                            setArea('');
                            advance(deepen(w));
                          }}
                        >
                          <Toy name="hat" /> Go deeper with Pal
                        </button>
                      </div>
                    )}
                    {!goal && turns.length < MAX_DISCOVERY && (
                      <button
                        className="pull"
                        onClick={() =>
                          advance({
                            guided: w.guided,
                            ambitionFirst: w.ambitionFirst,
                            turns,
                            minutes,
                            position: turns.length - 1,
                            page: 'answer',
                          })
                        }
                      >
                        <Toy name="target" /> Add a measurable target
                      </button>
                    )}
                    {w.guided && (context.commitment || context.budget || context.setting) && (
                      <dl className="life-details">
                        {context.commitment && (
                          <div>
                            <dt>Fit around</dt>
                            <dd>{context.commitment}</dd>
                          </div>
                        )}
                        {context.setting && (
                          <div>
                            <dt>Setting</dt>
                            <dd>{context.setting}</dd>
                          </div>
                        )}
                        {context.budget && (
                          <div>
                            <dt>Budget</dt>
                            <dd>{context.budget}</dd>
                          </div>
                        )}
                      </dl>
                    )}
                    {(resource || w.guided) && (
                      <div className="look public-lookup">
                        <label>
                          <input
                            type="checkbox"
                            checked={lookup}
                            onChange={(e) => setLookup(e.target.checked)}
                          />{' '}
                          Find it for me
                        </label>
                        <p>
                          {resource
                            ? 'Search nearby or online. ' + resource.purpose
                            : 'Optional. Look for a place nearby, a book or supplies for your first step.'}
                        </p>
                        {lookup && (
                          <>
                            <div className="lookup-scope" role="group" aria-label="Where to look">
                              <button type="button" aria-pressed={nearby} onClick={() => setScope('nearby')}>
                                Nearby
                              </button>
                              <button
                                type="button"
                                aria-pressed={!nearby}
                                onClick={() => setScope('anywhere')}
                              >
                                Online
                              </button>
                            </div>
                            <label>
                              Public search terms
                              <input
                                type="search"
                                maxLength={160}
                                value={query ?? resource?.query ?? ''}
                                placeholder={
                                  nearby ? 'e.g. free indoor walking track' : 'e.g. sketchbook under $15'
                                }
                                onChange={(e) => setQuery(e.target.value)}
                              />
                            </label>
                            {nearby && (
                              <label>
                                City or neighborhood
                                <input
                                  type="search"
                                  maxLength={72}
                                  placeholder="e.g. Portland, Maine"
                                  autoComplete="off"
                                  value={area}
                                  onChange={(e) => setArea(e.target.value)}
                                />
                              </label>
                            )}
                            <small>
                              Include your price limit in the search. Only these search fields go to OpenAI
                              web search. Leave out your street address. Check prices and availability before
                              spending.
                            </small>
                          </>
                        )}
                      </div>
                    )}
                    <button className="magic" onClick={build} disabled={!!busy}>
                      Reveal my resolution <Sparkles size={22} />
                    </button>
                  </div>
                ) : time ? (
                  <div className="time-grid">
                    {[10, 30, 60, 120, 180, 300].map((n) => (
                      <button
                        key={n}
                        type="button"
                        disabled={!!busy}
                        onClick={() => chooseTime(n)}
                        aria-pressed={minutes === n}
                      >
                        {n < 60 ? n + ' minutes' : n / 60 + (n === 60 ? ' hour' : ' hours')}
                      </button>
                    ))}
                  </div>
                ) : calendar ? (
                  <div className="dates">
                    {dates().map(([d, label]) => (
                      <button key={d} onClick={() => chooseDate(d)} aria-pressed={date === d}>
                        {label}
                        <span>{formatDate(d, true)}</span>
                      </button>
                    ))}
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        chooseDate(customDate);
                      }}
                    >
                      <label>
                        Pick another date{' '}
                        <input
                          type="date"
                          required
                          min={localDate()}
                          max="2100-12-31"
                          value={customDate}
                          onChange={(e) => setCustomDate(e.target.value)}
                        />
                      </label>
                      {customDate && (
                        <button type="submit">
                          Use this date <ArrowRight size={20} />
                        </button>
                      )}
                    </form>
                  </div>
                ) : (
                  <>
                    {i === 0 && (
                      <p className="guide">12–20 quick questions. Your answers shape what Pal asks next.</p>
                    )}
                    {freeReply && (
                      <OpenAnswer
                        turn={t}
                        busy={!!busy}
                        submit={(value) => pick(value, 'written')}
                        onError={setError}
                      />
                    )}
                    <div
                      className={'picks ' + (!i ? 'topics' : (t.style ?? 'choice'))}
                      role="group"
                      aria-labelledby="prompt"
                    >
                      {t.options.map((opt, index) =>
                        opt === t.hatIdea && !hasHat ? null : (
                          <button
                            className={'tone-' + index + (opt === t.hatIdea ? ' wild' : '')}
                            type="button"
                            key={opt}
                            disabled={!!busy}
                            onClick={() => pick(opt)}
                            aria-pressed={t.source !== 'written' && opt === t.answer}
                          >
                            {!i ? (
                              <Toy name={objects[index] ?? 'star'} />
                            ) : opt === t.hatIdea ? (
                              <Toy name="hat" />
                            ) : t.style === 'matchup' && t.art?.[index] ? (
                              <Toy name={t.art[index]} />
                            ) : (
                              <span className="letter">{String.fromCharCode(65 + index)}</span>
                            )}
                            <span>
                              {t.targets && index === 0 && <small className="pal-pick">Pal’s pick</small>}
                              {opt}
                              {t.targets?.[index]?.kind === 'total' && (
                                <small className="target-cost">{cadence(t.targets[index])}</small>
                              )}
                              {t.targets?.[index]?.kind === 'weeks' && (
                                <small className="target-cost">
                                  {t.targets[index].minutes * t.targets[index].sessions} of {minutes} min per
                                  week
                                </small>
                              )}
                            </span>
                            {t.answer === opt ? <Check size={18} /> : <ChevronRight size={19} />}
                          </button>
                        ),
                      )}
                    </div>
                    {t.hatIdea && !hasHat && (
                      <button disabled={!!busy} className="pull" onClick={() => pull(t.question)}>
                        <Toy name="hat" /> Pull a surprise from Pal’s hat
                      </button>
                    )}
                    {!w.guided && written(i) && !t.targets && !t.visions && (
                      <details className="own" open={t.source === 'written' || undefined}>
                        <summary>
                          <Pencil size={16} /> Use my own words
                        </summary>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const value = String(new FormData(e.currentTarget).get('answer')).trim();
                            if (value.length >= 3) pick(value, 'written');
                            else setError('Use at least three characters.');
                          }}
                        >
                          <input
                            type="text"
                            name="answer"
                            defaultValue={t.source === 'written' ? t.answer : ''}
                            maxLength={240}
                            minLength={3}
                            required
                            placeholder="One sentence is plenty"
                            aria-label="My own answer"
                            disabled={!!busy}
                          />
                          <button type="submit" aria-label="Use my answer" disabled={!!busy}>
                            <ArrowRight />
                          </button>
                        </form>
                        <small>Leave out names and private details.</small>
                      </details>
                    )}
                    {pending && !busy && (
                      <button className="magic retry" onClick={() => advance(w)}>
                        {error ? 'Try again' : 'Continue'}
                        <ArrowRight />
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
            {busy ? (
              <button className="quiet" onClick={stop}>
                Cancel
              </button>
            ) : (
              (earned > 0 || review) && (
                <details className="findings" key={'notes-' + key}>
                  <summary>
                    <NotebookPen size={17} />
                    Review my answers
                  </summary>
                  {turns.map(
                    (turn, n) =>
                      turn.answer && (
                        <button key={n} onClick={() => save({ ...w, position: n, page: 'answer' })}>
                          <span>
                            {turn.question}
                            <b>{turn.answer}</b>
                          </span>
                          <Pencil size={16} />
                        </button>
                      ),
                  )}
                  {minutes && (
                    <button onClick={() => save({ ...w, page: 'time' })}>
                      Weekly time · {minutes} minutes
                      <Pencil size={16} />
                    </button>
                  )}
                  {date && (
                    <button onClick={() => save({ ...w, page: 'date' })}>
                      Start · {formatDate(date, true)}
                      <Pencil size={16} />
                    </button>
                  )}
                </details>
              )
            )}
          </div>
        </div>
        <div className="work-note">
          <span>
            Pal uses AI to personalize your plan.{' '}
            {storageWarning ? 'Keep this tab open.' : 'Saved in this browser.'}
          </span>
          {!journey.plan && <Link href="/quick">Switch to the quick planner</Link>}
          {journey.plan && <Link href="/plan">Back to my plan</Link>}
        </div>
      </main>
    </>
  );
}
