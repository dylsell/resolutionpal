'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Pause, Play, RotateCcw, Sprout, X } from 'lucide-react';
import type { ResolutionPlan } from '@/lib/types';
import type { SessionKind } from '@/lib/log-session';
import { advanceClock, clockText, sessionInfo, type Clock } from '@/lib/session';
import { Pal, Toy } from './pal';
import styles from './session.module.css';

type SessionProps = {
  plan: ResolutionPlan;
  index?: number;
  tiny?: boolean;
  dayAvailable?: boolean;
  weeklyAction?: string;
  onComplete: (kind: SessionKind, index: number, creditDay: boolean) => void;
  onClose: () => void;
};

export default function Session({
  plan,
  index = -1,
  tiny = false,
  dayAvailable = false,
  weeklyAction,
  onComplete,
  onClose,
}: SessionProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const celebration = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const [small, setSmall] = useState(tiny);
  const [step, setStep] = useState(0);
  const [credit, setCredit] = useState(false);
  const [finish, setFinish] = useState<string>();
  const [clock, setClock] = useState<Clock>({ elapsedMs: 0, runningSince: null });
  const { action, guide, minutes, dayMinutes } = sessionInfo(plan, index);
  const canCredit = !small && dayAvailable && !!dayMinutes;
  const duration = (small ? Math.min(2, minutes) : minutes) * 60_000;
  const remaining = Math.max(0, duration - clock.elapsedMs);
  const running = clock.runningSince !== null;
  const title = small
    ? 'One tiny step'
    : (action?.title ?? (plan.goal?.kind === 'weeks' ? plan.goal.activity : plan.title));

  useEffect(() => {
    const node = dialog.current!;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    node.showModal();
    toggle.current?.focus({ preventScroll: true });
    return () => {
      node.close();
      root.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    if (!running || finish) return;
    function tick() {
      const now = Date.now();
      setClock((current) => advanceClock(current, now, duration, 'tick'));
    }
    const timer = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [running, duration, finish]);

  useEffect(() => {
    if (!finish) return;
    dialog.current?.scrollTo(0, 0);
    celebration.current?.focus({ preventScroll: true });
  }, [finish]);

  function leave() {
    dialog.current?.close();
    onClose();
  }

  function switchSize() {
    setClock(advanceClock(clock, Date.now(), duration, 'pause'));
    setCredit(false);
    setSmall(!small);
  }

  function complete() {
    if (finish) return;
    const day = canCredit && credit;
    setFinish(
      day
        ? 'Today counts toward your weekly goal.'
        : small
          ? 'You kept your resolution going with a tiny step.'
          : action && action.kind !== 'practice'
            ? 'One step closer. You’ve made the next one easier.'
            : plan.goal?.kind === 'total'
              ? 'Add any finished work to your tally when you return to your plan.'
              : 'You made time for something you care about.',
    );
    onComplete(small ? 'tiny' : action ? 'step' : 'weekly', action ? index : -1, day);
  }

  const text = clockText(remaining);
  const TimerIcon = running ? Pause : remaining === 0 ? RotateCcw : Play;

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className={styles.session}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
    >
      {finish ? (
        <div className={styles.celebrate}>
          <Pal mood="cheer" pin={plan.companion?.pin} />
          <h2 id={titleId} ref={celebration} tabIndex={-1}>
            You showed up!
          </h2>
          <p>{finish}</p>
          <button type="button" className={styles.primary} onClick={leave}>
            Back to my plan <ArrowRight size={18} />
          </button>
        </div>
      ) : (
        <>
          <div className={styles.bar}>
            <span>
              <Toy name="clock" /> {small ? 'Tiny session' : 'Focus session'}
            </span>
            <button type="button" onClick={leave} aria-label="Exit without logging">
              Exit <X size={18} />
            </button>
          </div>
          <h2 id={titleId} aria-live="polite">
            {title}
          </h2>
          <div className={styles.controls}>
            <div className={styles.dial} role="timer" aria-label="Time remaining">
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="46" fill="white" stroke="#dceafa" strokeWidth="6" />
                <circle
                  cx="50"
                  cy="50"
                  r="46"
                  pathLength="1"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray="1"
                  strokeDashoffset={1 - remaining / duration}
                  transform="rotate(-90 50 50)"
                />
              </svg>
              <span className={text.length > 5 ? styles.long : undefined}>{text}</span>
            </div>
            <div className={styles.buttons}>
              <button
                type="button"
                ref={toggle}
                className={styles.primary}
                onClick={() => setClock(advanceClock(clock, Date.now(), duration, 'toggle'))}
              >
                <TimerIcon size={17} fill={remaining === 0 ? 'none' : 'currentColor'} />
                {running ? 'Pause' : remaining === 0 ? 'Restart' : clock.elapsedMs ? 'Resume' : 'Start timer'}
              </button>
              <button type="button" className={styles.swap} onClick={switchSize}>
                <Sprout size={17} /> {small ? 'Full session' : 'Try a tiny step'}
              </button>
            </div>
          </div>
          <div role="status" className={styles.timeUp}>
            {remaining === 0 && 'Time’s up! Log what you tried when you’re ready.'}
          </div>
          {!small && guide ? (
            <div className={styles.guide}>
              <div className={styles.pager}>
                <button
                  type="button"
                  disabled={!step}
                  onClick={() => setStep(step - 1)}
                  aria-label="Previous step"
                >
                  <ArrowLeft size={18} />
                </button>
                <span>
                  Step {step + 1} of {guide.steps.length}
                </span>
                <button
                  type="button"
                  disabled={step === guide.steps.length - 1}
                  onClick={() => setStep(step + 1)}
                  aria-label="Next step"
                >
                  <ArrowRight size={18} />
                </button>
              </div>
              <div aria-live="polite" aria-atomic="true">
                <span className="sr-only">
                  Step {step + 1} of {guide.steps.length}.
                </span>
                <p>{guide.steps[step]}</p>
                {step === guide.steps.length - 1 && (
                  <p>
                    <b>Done when</b> · {guide.doneWhen}
                  </p>
                )}
              </div>
              <details>
                <summary>Need a hint?</summary>
                <p>
                  {guide.adjustIf.signal} {guide.adjustIf.change}
                </p>
              </details>
            </div>
          ) : (
            <p className={styles.direction} aria-live="polite">
              {small
                ? plan.minimumVersion
                : (action?.detail ?? weeklyAction ?? plan.weeklyRoutine[0]?.action ?? plan.minimumVersion)}
            </p>
          )}
          {canCredit && (
            <label className={styles.credit}>
              <input type="checkbox" checked={credit} onChange={(e) => setCredit(e.target.checked)} />
              <span>
                I reached {dayMinutes} {dayMinutes === 1 ? 'minute' : 'minutes'} today
              </span>
            </label>
          )}
          <button type="button" className={styles.log} onClick={complete}>
            <Check strokeWidth={3} size={18} />
            {credit && canCredit
              ? 'Log my day'
              : small
                ? 'Log my tiny step'
                : action && action.kind !== 'practice'
                  ? 'Mark step done'
                  : 'Log my attempt'}
          </button>
        </>
      )}
    </dialog>
  );
}
