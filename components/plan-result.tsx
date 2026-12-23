'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { hasQuizDraft, useJourney } from '@/lib/journey';
import { addDays, formatDate, localDate } from '@/lib/dates';
import { yearCheckpointDate } from '@/lib/calendar';
import { setFirstWeekProgress } from '@/lib/first-week';
import { checkpointGoal, goalProgress } from '@/lib/goal';
import { updateYearProgress } from '@/lib/year-progress';
import { planAsText } from '@/lib/export';
import { track } from '@/lib/client';
import { Header, Footer } from './header';
import { Arrow, Check, Clock, Heart, Leaf, Spark } from './icons';
import { Backup, Restore } from './backup';
import PlanExports, { ExportProvider } from './plan-exports';
import AgentBrief from './agent-brief';
import Pitch from './pitch';
import { CalendarDays, Compass, Map as MapIcon, Pencil } from 'lucide-react';
import { canCreditDay, logSession } from '@/lib/log-session';
import Session from './session';
import WeeklyVisit from './weekly';
import ResourceFinder from './resource-finder';
import SmallerStart from './smaller-start';
import YearCheckpoint from './year-checkpoint';
import type { ResourceResult } from '@/lib/resources';

const tabs = [
  ['today', 'Today', Compass],
  ['roadmap', 'Roadmap', MapIcon],
  ['reminders', 'Reminders', CalendarDays],
] as const;
type View = (typeof tabs)[number][0];

export default function PlanResult() {
  const { journey, clear, update, storageWarning } = useJourney();
  const router = useRouter();
  const [status, setStatus] = useState('');
  const [manualCopy, setManualCopy] = useState('');
  const [view, setView] = useState<View>('today');
  const [session, setSession] = useState<{ index: number; tiny: boolean; action?: string }>();
  const shouldFocusNext = useRef(false);
  const firstWeekProgress = journey?.plan?.firstWeekProgress;
  useEffect(() => {
    if (!shouldFocusNext.current) return;
    shouldFocusNext.current = false;
    (
      document.getElementById('start-here-title') ??
      document.getElementById('year-checkpoint-title') ??
      document.getElementById('first-week-title')
    )?.focus();
  }, [firstWeekProgress]);
  useEffect(() => {
    function readHash() {
      const key = location.hash.slice(1);
      if (key === 'plan-exports-title' || key === 'reminders') setView('reminders');
      else if (/^(first-week|year-path|roadmap)/.test(key)) setView('roadmap');
      else setView('today');
    }
    readHash();
    window.addEventListener('hashchange', readHash);
    window.addEventListener('popstate', readHash);
    return () => {
      window.removeEventListener('hashchange', readHash);
      window.removeEventListener('popstate', readHash);
    };
  }, []);
  function navigate(next: View) {
    if (next !== view) history.pushState(null, '', '#' + next);
    setView(next);
    const tab = document.getElementById('tab-' + next);
    tab?.focus({ preventScroll: true });
    tab?.scrollIntoView({ block: 'nearest' });
  }
  if (!journey)
    return (
      <>
        <Header minimal />
        <main id="main-content" className="loading-shell">
          <Image loading="eager" src="/pal.png" alt="" width={100} height={100} />
          <p>Opening your next chapter…</p>
        </main>
      </>
    );
  if (!journey.plan)
    return (
      <>
        <Header minimal />
        <main id="main-content" className="empty-state section-container">
          <div className="empty-icon">
            <Image
              loading="eager"
              src="/pal.png"
              alt="Pal, ready to help you make a plan"
              width={160}
              height={160}
            />
          </div>
          <h1>
            {journey.quickDraft || hasQuizDraft(journey)
              ? 'Pick up where you left off.'
              : 'Ready for a fresh start?'}
          </h1>
          <p>
            Your plan lives in the browser where you made it. If you switched devices, you can bring it here
            with a backup.
          </p>
          <Link
            href={journey.quickDraft && !hasQuizDraft(journey) ? '/quick' : '/start'}
            className="button button-primary"
          >
            {journey.quickDraft || hasQuizDraft(journey) ? 'Continue my plan' : 'Build my plan'} <Arrow />
          </Link>
          <Restore />
        </main>
        <Footer />
      </>
    );
  const { plan, intake, quick } = journey;
  const { resourceBrief, chosenResource, firstSession, yearPath } = plan;
  const finitePlan = yearPath === null;
  const resourceIndex = resourceBrief?.actionIndex ?? 0;
  const completed = plan.firstWeekProgress?.completed ?? [];
  const nextIndex = plan.firstWeek.findIndex((_, index) => !completed.includes(index));
  const nextIndexes = plan.firstWeek.map((_, index) => index).filter((index) => index !== nextIndex);
  if (nextIndex !== -1) nextIndexes.unshift(nextIndex);
  const firstPracticeIndex = plan.firstWeek.findIndex((action) => action.kind === 'practice');

  function measureTarget(tallies = plan?.companion?.tallies ?? []) {
    const goal = plan?.goal;
    if (
      goal &&
      goal.kind !== 'once' &&
      goalProgress(goal, plan?.companion?.tallies ?? []) < goal.count &&
      goalProgress(goal, tallies) >= goal.count
    )
      track('target_reached');
  }

  function changeProgress(change: Parameters<typeof setFirstWeekProgress>[2]) {
    const { progress, events } = setFirstWeekProgress(plan!, intake, change);
    if (change.type === 'step') shouldFocusNext.current = true;
    update((current) =>
      current.plan ? { ...current, plan: { ...current.plan, firstWeekProgress: progress } } : current,
    );
    events.forEach((event) => track(event));
  }

  function changeYearProgress(change: Parameters<typeof updateYearProgress>[2]) {
    if (change !== 'undo' && change.outcome === 'met') track('stage_met');
    update((current) => {
      const plan = current.plan;
      if (!plan?.yearPath) return current;
      const yearProgress = updateYearProgress(plan.yearPath, plan.yearProgress, change);
      return { ...current, plan: { ...plan, yearProgress } };
    });
  }

  function chooseResource(resource?: ResourceResult) {
    update((current) =>
      current.plan ? { ...current, plan: { ...current.plan, chosenResource: resource } } : current,
    );
  }
  async function copyPlan() {
    const text = planAsText(plan!, intake);
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Your plan is copied. Put it somewhere you’ll see it.');
      setManualCopy('');
      track('copy');
    } catch {
      setManualCopy(text);
      setStatus('Select and copy your plan below.');
    }
  }
  function printPlan() {
    track('print');
    window.print();
  }
  async function shareTool() {
    const url = 'https://resolutionpal.com';
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Resolution Pal',
          text: 'A resolution that fits your real life. Make a small, doable plan for something that matters.',
          url,
        });
        setStatus('A little encouragement, passed along.');
      } else {
        await navigator.clipboard.writeText(url);
        setStatus('The Resolution Pal link is copied. Your personal plan stays private.');
      }
      track('share');
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setManualCopy(url);
      setStatus('Copy this link to share Resolution Pal. Your answers aren’t included.');
    }
  }
  function clearPlan() {
    if (
      window.confirm(
        'Clear this plan and all its answers from this browser? Copy or print it first if you’d like to keep it.',
      )
    ) {
      clear();
      track('clear');
      router.push(quick ? '/' : '/start');
    }
  }
  if (journey.workshop?.page === 'review' && plan.companion?.accepted === false) {
    return (
      <Pitch
        workshop={journey.workshop}
        plan={plan}
        warning={storageWarning}
        clear={clearPlan}
        replace={(p) =>
          update((j) => ({
            ...j,
            intake: { ...j.intake, goal: p.title },
            plan: { ...p, companion: p.companion ?? { accepted: false } },
          }))
        }
      />
    );
  }
  return (
    <ExportProvider key={intake.startDate} plan={plan} intake={intake} quick={quick}>
      <Header minimal />
      <main id="main-content" className="result-page plan-workspace section-container">
        <div className="result-topbar no-print">
          <span className="saved-label">
            <span className="status-dot" />
            {storageWarning ? 'Keep this tab open' : 'Saved in this browser'}
          </span>
          <Link href={quick ? '/quick?edit=1' : '/start?edit=1'} className="text-button">
            <Pencil size={14} />{' '}
            {quick
              ? 'Edit my plan'
              : journey.workshop || journey.adaptive
                ? 'Edit my answers'
                : 'Start a new quiz'}
          </Link>
        </div>
        {storageWarning && (
          <div className="notice storage-notice no-print" role="status">
            {storageWarning}
          </div>
        )}
        <header className="result-heading">
          <h1>{plan.title}</h1>
          <p>{plan.resolution}</p>
          <div className="plan-meta">
            <span>
              <Clock size={17} />
              {intake.minutesPerWeek} minutes a week
            </span>
            <span>Starting {formatDate(intake.startDate)}</span>
          </div>
          <AgentBrief />
          <nav id="plan-menu" className="plan-menu no-print" aria-label="Your plan">
            {tabs.map(([id, label, Icon]) => (
              <button key={id} id={'tab-' + id} aria-pressed={view === id} onClick={() => navigate(id)}>
                <Icon size={19} />
                {label}
              </button>
            ))}
          </nav>
          <p className="print-brand">Made with Resolution Pal · resolutionpal.com</p>
        </header>
        {session && (
          <Session
            plan={plan}
            index={session.index}
            tiny={session.tiny}
            weeklyAction={session.action}
            dayAvailable={canCreditDay(plan, intake, localDate())}
            onClose={() => setSession(undefined)}
            onComplete={(kind, index, credit) => {
              const result = logSession(plan, intake, kind, index, credit, localDate());
              measureTarget(result.plan.companion?.tallies);
              update((j) => ({ ...j, plan: result.plan }));
              result.events.forEach(track);
              track('session_logged');
            }}
          />
        )}
        <div data-pane={view === 'today'}>
          <WeeklyVisit
            plan={plan}
            quick={quick}
            openSession={(index, tiny, action) => {
              setSession({ index, tiny, action });
              track('session_opened');
            }}
            roadmap={() => navigate('roadmap')}
            reminders={() => navigate('reminders')}
            intake={intake}
            update={(companion) => {
              measureTarget(companion.tallies);
              if (companion.finished && !plan.companion?.finished) track('target_reached');
              const latest = companion.weeks?.at(-1);
              let progress = plan.firstWeekProgress;
              if (latest?.outcome === 'full' && !progress?.firstPracticeOn) {
                progress = { completed: [], ...progress, firstPracticeOn: latest.day };
                track('first_practice_attempted');
                if (latest.day >= intake.startDate && latest.day < addDays(intake.startDate, 7))
                  track('first_practice_week_one');
              } else if (latest?.outcome === 'little' && !progress?.smallerTriedOn) {
                progress = { completed: [], ...progress, smallerTriedOn: latest.day, smallerTried: true };
                track('smaller_attempted');
              }
              update((j) =>
                j.plan ? { ...j, plan: { ...j.plan, companion, firstWeekProgress: progress } } : j,
              );
            }}
          />
        </div>
        <div data-pane={view === 'roadmap'}>
          <section className="first-week-section" aria-labelledby="first-week-title">
            <div className="result-section-heading">
              <h2 id="first-week-title" tabIndex={-1}>
                <span className="screen-week-title">
                  {nextIndex === -1 ? 'Your first week' : 'Start here'}
                </span>
                <span className="print-week-title">Your first week</span>
              </h2>
              <span className="section-date">
                {formatDate(intake.startDate, true)} – {formatDate(addDays(intake.startDate, 6), true)}
              </span>
            </div>
            <div className="first-week-grid">
              {nextIndexes.map((i) => {
                const action = plan.firstWeek[i];
                const active = i === nextIndex;
                return (
                  <article
                    key={`${action.title}-${i}`}
                    id={'first-week-action-' + (i + 1)}
                    className={active ? 'action-card now-card' : 'action-card'}
                    style={{ '--task-order': i } as CSSProperties}
                  >
                    <div className="now-card-context">
                      <span>
                        {active
                          ? action.kind === 'practice'
                            ? 'Practice'
                            : action.kind === 'acquire'
                              ? 'Find what you need'
                              : 'Get ready'
                          : completed.includes(i)
                            ? 'Earlier this week'
                            : 'Later this week'}
                      </span>
                      <span className="time-badge">
                        <Clock size={15} />
                        {action.minutes} min
                      </span>
                    </div>
                    <h3 id={active ? 'start-here-title' : undefined} tabIndex={active ? -1 : undefined}>
                      {action.title}
                    </h3>
                    <p>{action.detail}</p>
                    {i === resourceIndex && chosenResource && (
                      <div className="first-step-resource">
                        <p>
                          <strong>Saved for this step</strong>{' '}
                          <a href={chosenResource.sourceUrl} target="_blank" rel="noreferrer">
                            {chosenResource.title}
                          </a>{' '}
                          {chosenResource.sourceNote}
                        </p>
                        <button
                          className="text-button no-print"
                          type="button"
                          onClick={() => chooseResource()}
                        >
                          Remove resource
                        </button>
                      </div>
                    )}
                    {i === resourceIndex && resourceBrief && !chosenResource && (
                      <ResourceFinder
                        key={resourceBrief.scope + resourceBrief.query}
                        brief={resourceBrief}
                        selected={chosenResource}
                        onChoose={chooseResource}
                      />
                    )}
                    {i === firstPracticeIndex && firstSession && (
                      <section className="first-session" aria-labelledby="first-session-title">
                        <h4 id="first-session-title">Your first session</h4>
                        <ol>
                          {firstSession.steps.map((step, index) => (
                            <li key={index}>{step}</li>
                          ))}
                        </ol>
                        <dl>
                          <div>
                            <dt>Done when</dt>
                            <dd>{firstSession.doneWhen}</dd>
                          </div>
                          <div>
                            <dt>What to watch for</dt>
                            <dd>{firstSession.adjustIf.signal}</dd>
                          </div>
                          <div>
                            <dt>What to change</dt>
                            <dd>{firstSession.adjustIf.change}</dd>
                          </div>
                        </dl>
                      </section>
                    )}
                    {(active || completed.includes(i)) && (
                      <div className="action-completion no-print">
                        {completed.includes(i) && (
                          <span>
                            <Check size={16} /> Done
                          </span>
                        )}
                        <button
                          className={active ? 'button button-primary' : 'text-button'}
                          type="button"
                          onClick={() => changeProgress({ type: 'step', index: i })}
                          aria-label={
                            (completed.includes(i)
                              ? 'Undo completion for '
                              : action.kind === 'practice'
                                ? 'I tried it: '
                                : 'Mark done: ') + action.title
                          }
                        >
                          {completed.includes(i)
                            ? 'Undo'
                            : action.kind === 'practice'
                              ? 'I tried it'
                              : 'Mark done'}
                        </button>
                      </div>
                    )}
                    {active && (
                      <SmallerStart plan={plan} onToggle={() => changeProgress({ type: 'smaller' })} />
                    )}
                  </article>
                );
              })}
            </div>
          </section>
          {yearPath && (
            <section className="year-path" aria-labelledby="year-path-title">
              <h2 id="year-path-title">Your year ahead</h2>
              <YearCheckpoint
                path={yearPath}
                progress={plan.yearProgress}
                startDate={intake.startDate}
                onCheckIn={changeYearProgress}
              />
              <ol className="year-path-grid" role="list">
                {yearPath.stages.map((stage, index) => {
                  const fromMonth = index === 0 ? 1 : yearPath.stages[index - 1].throughMonth + 1;
                  const monthLabel =
                    fromMonth === stage.throughMonth
                      ? 'Month ' + fromMonth
                      : 'Months ' + fromMonth + '–' + stage.throughMonth;
                  return (
                    <li key={stage.throughMonth} className="year-path-stage">
                      <p className="year-path-months">
                        {monthLabel}
                        {plan.yearProgress?.checkIns.some(
                          (entry) => entry.throughMonth === stage.throughMonth && entry.outcome === 'met',
                        ) && (
                          <span className="no-print">
                            {' '}
                            <Check size={14} /> Reached
                          </span>
                        )}
                      </p>
                      <h3>{stage.title}</h3>
                      <p>{stage.detail}</p>
                      {plan.goal && (
                        <strong className="stage-aim">{checkpointGoal(plan.goal, stage.throughMonth)}</strong>
                      )}
                      <p className="year-path-check">
                        <strong>
                          Check in{' '}
                          {formatDate(yearCheckpointDate(intake.startDate, stage.throughMonth), true)}
                        </strong>
                        {stage.check}
                      </p>
                      {stage.nextAttempt && (
                        <p className="print-stage-action">
                          <strong>Try next</strong> {stage.nextAttempt}
                        </p>
                      )}
                      {stage.adjustment && (
                        <p className="print-stage-action">
                          <strong>Change approach</strong> {stage.adjustment}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
          <div className="meaning-grid">
            <section className="meaning-card">
              <span className="eyebrow">
                <Heart size={17} /> YOUR REASON TO COME BACK
              </span>
              <h2>Why this matters.</h2>
              <p>{plan.why}</p>
            </section>
            <section className="meaning-card meaning-success">
              <span className="eyebrow">
                <Spark size={17} /> SOMETHING TO WORK TOWARD
              </span>
              <h2>Your version of progress.</h2>
              <p>{plan.successMeasure}</p>
            </section>
          </div>
          <section className="rhythm-section">
            <div className="rhythm-main">
              <h2>{finitePlan ? 'How to finish' : 'Your weekly rhythm'}</h2>
              <div className="routine-list">
                {plan.weeklyRoutine.map((routine, i) => (
                  <article key={`${routine.action}-${i}`}>
                    <span className="routine-symbol">
                      <Leaf size={20} />
                    </span>
                    <div>
                      <h3>{routine.action}</h3>
                      <p>{routine.frequency}</p>
                    </div>
                    <span className="routine-time">
                      {routine.minutesPerWeek}
                      <small>{finitePlan ? 'min' : 'min / week'}</small>
                    </span>
                  </article>
                ))}
              </div>
            </div>
            <aside className="kindness-card">
              <Heart size={26} />
              <h3>{finitePlan ? 'Your smaller version' : 'Your busy-week version'}</h3>
              <p>{plan.minimumVersion}</p>
              <div className="kindness-rule" />
              <strong>How to get back on track</strong>
              <p>{plan.obstaclePlan}</p>
              <span className="handwritten">You’re allowed to begin again.</span>
            </aside>
          </section>
          {!firstSession && plan.practiceGuide?.length ? (
            <section className="practice-guide" aria-labelledby="practice-guide-title">
              <h2 id="practice-guide-title">Make it work for you</h2>
              <div className="practice-guide-grid">
                {plan.practiceGuide.map(({ title, detail }, index) => (
                  <article key={index}>
                    <h3>{title}</h3>
                    <p>{detail}</p>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
          {yearPath === undefined && (
            <>
              <section className="milestones-section">
                <div className="result-section-heading">
                  <div>
                    <h2>Your first 90 days</h2>
                  </div>
                </div>
                <div className="milestone-grid">
                  {plan.milestones.map((milestone, i) => (
                    <article key={milestone.day} className="milestone-card">
                      <div className="milestone-marker">
                        <span>{i === 2 ? <Spark size={21} /> : <Leaf size={21} />}</span>
                        <div className="milestone-line" />
                      </div>
                      <span className="eyebrow">
                        DAY {milestone.day} · {formatDate(addDays(intake.startDate, milestone.day), true)}
                      </span>
                      <h3>{milestone.title}</h3>
                      <p>{milestone.detail}</p>
                    </article>
                  ))}
                </div>
              </section>
              {plan.maintenance && (
                <section className="meaning-card maintenance-card" aria-labelledby="maintenance-title">
                  <h2 id="maintenance-title">After day 90</h2>
                  <dl>
                    <div>
                      <dt>When to check in</dt>
                      <dd>{plan.maintenance.checkIn}</dd>
                    </div>
                    <div>
                      <dt>What to do next</dt>
                      <dd>{plan.maintenance.adjust}</dd>
                    </div>
                  </dl>
                </section>
              )}
            </>
          )}
          <section className="reflection-section">
            <span className="eyebrow">A QUESTION TO KEEP CLOSE</span>
            <h2>“{plan.reflection.replace(/^['“]|['”]$/g, '')}”</h2>
            <p>Come back to this when you’re ready to check in with yourself.</p>
          </section>
          <section className="encouragement">
            <Image src="/pal.png" width={86} height={86} alt="Pal, your little planning companion" />
            <div>
              <span className="eyebrow">A LITTLE NOTE FROM YOUR PAL</span>
              <p>{plan.encouragement}</p>
            </div>
          </section>
        </div>
        <div data-pane={view === 'reminders'}>
          <PlanExports />
          <Backup plan={plan} intake={intake} quick={quick} />
          <div className="result-footer-actions no-print">
            <div>
              <h2>Keep a copy</h2>
            </div>
            <div>
              <button className="button button-outline" type="button" onClick={copyPlan}>
                <CopyIcon />
                Copy my plan
              </button>
              <button className="button button-outline" type="button" onClick={printPlan}>
                <PrintIcon />
                Print / save PDF
              </button>
            </div>
          </div>
          <div className="result-status no-print" role="status" aria-live="polite">
            {status}
          </div>
          {manualCopy && (
            <div className="manual-copy no-print">
              <label htmlFor="manual-copy">Select and copy</label>
              <textarea
                id="manual-copy"
                value={manualCopy}
                readOnly
                rows={6}
                onFocus={(e) => e.target.select()}
              />
              <button className="text-button" type="button" onClick={() => setManualCopy('')}>
                Close
              </button>
            </div>
          )}
          <div className="result-smallprint no-print">
            <p>
              {quick ? 'Built in your browser.' : 'Made with AI, using your answers.'} Clearing your browser
              data removes your plan and progress.
            </p>
            <div>
              <button className="text-button" type="button" onClick={shareTool}>
                Share Resolution Pal <Arrow size={15} />
              </button>
              <button className="text-button" type="button" onClick={clearPlan}>
                Clear my plan
              </button>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </ExportProvider>
  );
}
function CopyIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="8" y="8" width="12" height="13" rx="2" />
      <path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" />
    </svg>
  );
}
function PrintIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 14h12v7H6zM18 12h.01" />
    </svg>
  );
}
