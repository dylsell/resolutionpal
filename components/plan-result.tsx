'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { hasQuizDraft, useJourney } from '@/lib/journey';
import { addDays, formatDate } from '@/lib/dates';
import { yearCheckpointDate } from '@/lib/calendar';
import { setFirstWeekProgress } from '@/lib/first-week';
import { checkpointGoal } from '@/lib/goal';
import { updateYearProgress } from '@/lib/year-progress';
import { planAsText } from '@/lib/export';
import { track } from '@/lib/client';
import { Header, Footer } from './header';
import { Arrow, Check, Clock, Heart, Leaf, Spark } from './icons';
import PlanExports from './plan-exports';
import Pitch from './pitch';
import WeeklyVisit from './weekly';
import ResourceFinder from './resource-finder';
import SmallerStart from './smaller-start';
import YearCheckpoint from './year-checkpoint';
import type { ResourceResult } from '@/lib/resources';

export default function PlanResult() {
  const { journey, clear, update, storageWarning } = useJourney();
  const router = useRouter();
  const [status, setStatus] = useState('');
  const [manualCopy, setManualCopy] = useState('');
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
          <span className="eyebrow">THERE’S ROOM FOR A FRESH START</span>
          <h1>
            Your plan starts
            <br />
            with your something.
          </h1>
          <p>
            {hasQuizDraft(journey)
              ? 'Your draft is right where you left it. A few more thoughtful minutes, and you’ll have a way forward.'
              : 'A few questions about what matters, and a little room for what comes next.'}
          </p>
          <Link href="/start" className="button button-primary">
            {hasQuizDraft(journey) ? 'Continue my plan' : 'Make my plan'} <Arrow />
          </Link>
        </main>
        <Footer />
      </>
    );
  const { plan, intake } = journey;
  const { resourceBrief, chosenResource, firstSession, yearPath } = plan;
  const finitePlan = yearPath === null;
  const resourceIndex = resourceBrief?.actionIndex ?? 0;
  const completed = plan.firstWeekProgress?.completed ?? [];
  const nextIndex = plan.firstWeek.findIndex((_, index) => !completed.includes(index));
  const nextIndexes = plan.firstWeek.map((_, index) => index).filter((index) => index !== nextIndex);
  if (nextIndex !== -1) nextIndexes.unshift(nextIndex);
  const firstPracticeIndex = plan.firstWeek.findIndex((action) => action.kind === 'practice');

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
      router.push('/start');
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
    <>
      <Header minimal />
      <main id="main-content" className="result-page plan-workspace section-container">
        <div className="result-topbar no-print">
          <span className="saved-label">
            <span className="status-dot" />
            {storageWarning ? 'Keep this tab open' : 'Your plan is saved in this browser'}
          </span>
          <Link href="/start?edit=1" className="text-button">
            Edit my answers <Arrow size={15} />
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
          <nav className="jump no-print" aria-label="Your plan">
            <a href="#first-week-title">First week</a>
            {yearPath && <a href="#year-path-title">My year</a>}
            <a href="#plan-exports-title">Calendar &amp; exports</a>
          </nav>
          <p className="print-brand">Made with Resolution Pal · resolutionpal.com</p>
        </header>
        <WeeklyVisit
          plan={plan}
          intake={intake}
          update={(companion) => {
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
            update((j) => (j.plan ? { ...j, plan: { ...j.plan, companion, firstWeekProgress: progress } } : j));
          }}
        />
        <section className="first-week-section" aria-labelledby="first-week-title">
          <div className="result-section-heading">
            <h2 id="first-week-title" tabIndex={-1}>
              <span className="screen-week-title">{nextIndex === -1 ? 'Your first week' : 'Start here'}</span>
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
                      <button className="text-button no-print" type="button" onClick={() => chooseResource()}>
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
                        {completed.includes(i) ? 'Undo' : action.kind === 'practice' ? 'I tried it' : 'Mark done'}
                      </button>
                    </div>
                  )}
                  {active && <SmallerStart plan={plan} onToggle={() => changeProgress({ type: 'smaller' })} />}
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
                    {plan.goal && <strong className="stage-aim">{checkpointGoal(plan.goal, stage.throughMonth)}</strong>}
                    <p className="year-path-check">
                      <strong>
                        Check in {formatDate(yearCheckpointDate(intake.startDate, stage.throughMonth), true)}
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
        <PlanExports key={intake.startDate} plan={plan} intake={intake} />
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
            <textarea id="manual-copy" value={manualCopy} readOnly rows={6} onFocus={(e) => e.target.select()} />
            <button className="text-button" type="button" onClick={() => setManualCopy('')}>
              Close
            </button>
          </div>
        )}
        <div className="result-smallprint no-print">
          <p>
            Made with AI, using your answers. Make the plan your own as you go. Your saved plan lives in this
            browser; clearing browser data will remove it.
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
      </main>
      <Footer />
    </>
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
