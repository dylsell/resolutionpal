import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, RefreshCw, Sparkles, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { Shelf, Toy } from './pal';
import { GoalCard } from './goal-card';
import { adjustGoal, checkpointGoal, goalLabel } from '@/lib/goal';
import { Header } from './header';
import type { ResolutionPlan } from '@/lib/types';
import {
  chosenVision,
  requestPlan,
  type Revision,
  type Workshop,
  type ObjectId,
  topics,
  objects,
} from '@/lib/workshop';
import { postApi, track } from '@/lib/client';
import { formatDate } from '@/lib/dates';
import s from './agent-brief.module.css';

export default function Pitch({
  plan,
  workshop,
  warning,
  replace,
  clear,
}: {
  plan: ResolutionPlan;
  workshop: Workshop;
  warning: string;
  replace: (plan: ResolutionPlan) => void;
  clear: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [ambition, showAmbition] = useState(false);
  const [message, setMessage] = useState('');
  const [previous, setPrevious] = useState<ResolutionPlan>();
  const active = useRef<AbortController | null>(null);
  const pitchTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    pitchTitle.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [plan]);
  const first = plan.firstWeek[0];
  const resource = plan.chosenResource;
  const stages = plan.yearPath?.stages;
  const items = new Set<ObjectId>([objects[topics.indexOf(workshop.turns[0].answer ?? '')] ?? 'star']);
  workshop.turns.forEach((t) => {
    if (t.prop && items.size < 4) items.add(t.prop);
  });

  async function revise(intent: Revision['intent']) {
    if (active.current) return;
    if (
      (intent === 'bigger' || intent === 'easier') &&
      plan.goal &&
      plan.goal.kind !== 'once' &&
      workshop.minutes
    ) {
      const changed = adjustGoal(plan.goal, intent, workshop.minutes, chosenVision(workshop.turns));
      if (goalLabel(changed) === goalLabel(plan.goal)) {
        setMessage(
          intent === 'bigger'
            ? 'That’s the largest target I can fit into your year. You can edit your weekly time or choose a new idea.'
            : 'This is already the smallest target for this idea. Try changing the first step.',
        );
        return;
      }
    }
    const c = new AbortController();
    active.current = c;
    setMessage('');
    setBusy(true);
    showAmbition(false);
    const revision = {
      intent,
      goal: plan.goal,
      title: plan.title,
      resolution: plan.resolution,
      start: first.title + ' ' + first.detail,
    };
    try {
      const result = await postApi<{ plan: ResolutionPlan }>(
        '/api/plan',
        requestPlan(workshop, revision),
        c.signal,
      );
      if (c.signal.aborted) return;
      if (!result.plan?.firstWeek?.length)
        throw new Error('Pal couldn’t finish that change. Your original plan is safe.');
      if (
        intent === 'first' &&
        result.plan.firstWeek[0].detail === first.detail &&
        result.plan.firstWeek[0].title === first.title
      )
        throw new Error('Pal landed on the same first move. Try another idea or adjust your answers.');
      const keep =
        resource && plan.resourceBrief && plan.resourceBrief.query === result.plan.resourceBrief?.query;
      setPrevious(plan);
      const revised =
        intent === 'first'
          ? {
              ...plan,
              firstWeek: result.plan.firstWeek,
              firstSession: result.plan.firstSession,
              resourceBrief: result.plan.resourceBrief,
              chosenResource: undefined,
              minimumVersion: result.plan.minimumVersion,
              obstaclePlan: result.plan.obstaclePlan,
            }
          : result.plan;
      replace({ ...revised, ...(keep && { chosenResource: resource }) });
      track('pitch_changed');
      setMessage('Here’s the new version. You can still undo that change.');
    } catch (e) {
      if (!c.signal.aborted) setMessage(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      active.current = null;
      setBusy(false);
    }
  }
  function accept() {
    track('pitch_accepted');
    replace({ ...plan, companion: { accepted: true } });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  return (
    <>
      <Header minimal />
      <main className="reveal" id="main-content">
        <div className="parchment">
          <div className="proposal">
            <div className="chapter">
              <Sparkles size={19} />
              Pal’s pick for you
            </div>
            <h1 ref={pitchTitle} tabIndex={-1}>
              {plan.title}
            </h1>
            <p className="promise">{plan.resolution}</p>
            <p className="reason">{plan.why}</p>
          </div>
          <div className="celebration">
            <Shelf items={[...items]} mood={busy ? 'think' : 'cheer'} pin="star" />
            <div aria-hidden="true" className="confetti">
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} style={{ transform: 'rotate(' + i * 30 + 'deg)' }} />
              ))}
            </div>
          </div>
          {plan.goal && (
            <GoalCard goal={plan.goal} vision={chosenVision(workshop.turns)}>
              <p>
                <b>What counts</b> · {plan.successMeasure}
              </p>
              <p>
                <b>After a setback</b> · {plan.obstaclePlan}
              </p>
            </GoalCard>
          )}
          <div className="preview-move">
            <Toy name="target" />
            <div>
              <span>First move · {first.minutes} min</span>
              <h2>{first.title}</h2>
              <p>{first.detail}</p>
              {resource && (
                <p>
                  <a href={resource.sourceUrl} target="_blank" rel="noreferrer">
                    {resource.title}
                  </a>{' '}
                  {resource.sourceNote}
                </p>
              )}
              {!resource && plan.resourceBrief && (
                <p>{plan.resourceBrief.purpose} You can search from your plan.</p>
              )}
            </div>
          </div>
          {stages && (
            <details className="glimpse">
              <summary>
                See your year · {stages.length} checkpoints <ChevronDown size={19} />
              </summary>
              <ol>
                {stages.map((s) => (
                  <li key={s.throughMonth}>
                    <b>
                      Month {s.throughMonth} · {s.title}
                    </b>
                    {s.detail}
                    {plan.goal && (
                      <strong className="stage-aim">{checkpointGoal(plan.goal, s.throughMonth)}</strong>
                    )}
                    <p>{s.check}</p>
                  </li>
                ))}
              </ol>
            </details>
          )}
          <p className={s.pitch}>
            <Sparkles size={18} aria-hidden />
            <span>
              <strong>Next, give your AI agent a coaching brief.</strong> It’ll know your target, what
              could get in the way and how to help you restart.
            </span>
          </p>
          <div className="pitch-footer">
            <span>
              {workshop.minutes} minutes a week · Starting {formatDate(workshop.date!, true)}
            </span>
            <button className="magic" disabled={busy} onClick={accept}>
              This is my resolution <ArrowRight />
            </button>
          </div>
        </div>
        {warning && <p role="alert">{warning}</p>}
        <div aria-live="polite" className="pitch-message">
          {busy ? 'Pal is sketching another version…' : message}
        </div>
        <div className="revise">
          <button disabled={busy} onClick={() => revise('idea')}>
            <RefreshCw size={15} />
            Try another idea
          </button>
          <button disabled={busy} onClick={() => showAmbition(!ambition)} aria-expanded={ambition}>
            Change the ambition <ChevronDown size={17} />
          </button>
          <button disabled={busy} onClick={() => revise('first')}>
            Change my first step
          </button>
          {previous && (
            <button
              disabled={busy}
              onClick={() => {
                replace(previous);
                setPrevious(undefined);
                setMessage('Original version restored.');
              }}
            >
              <Undo2 size={15} /> Undo
            </button>
          )}
        </div>
        {ambition && (
          <div className="revise">
            <button onClick={() => revise('easier')}>Make it gentler</button>
            <button onClick={() => revise('bigger')}>Stretch me a bit</button>
          </div>
        )}
        {!busy && (
          <div className="revise subtle">
            <Link href="/start?edit=1">Edit answers</Link>
            <button onClick={clear}>Clear my plan</button>
          </div>
        )}
      </main>
    </>
  );
}
