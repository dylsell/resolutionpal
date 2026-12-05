'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { postApi, RequestError, track } from '@/lib/client';
import { addDays, formatDate, localDate, nextJanuaryFirst } from '@/lib/dates';
import { useJourney } from '@/lib/journey';
import { ADAPTIVE_MIN_ANSWERS, allowsWrittenAnswer, isDiscoveryPreview, isPlanClarification, isSingleLineAnswer, questionDimensions, QUIZ_CONVERSATION_LENGTH, QUIZ_PREVIEW_STEP, QUIZ_QUESTION_COUNT, WRITTEN_ANSWER_LIMIT, WRITTEN_ANSWER_MIN_LENGTH } from '@/lib/quiz';
import type { AdaptiveJourney, AdaptiveTurn, PlanResultResponse } from '@/lib/types';
import { Header } from './header';
import { Arrow, Check, Heart } from './icons';

const category: AdaptiveTurn = {
  question: 'What would you like to make more room for?',
  options: [
    'Move more',
    'Read or learn',
    'Make something',
    'Connect with people',
    'Rest and reset',
    'Work and money',
    'Help me choose',
  ],
};

const timeQuestion = 'How much time can you give this in a typical week?';
const dateQuestion = 'When would you like to start?';
const weeklyChoices = [10, 30, 60, 120];
const suggestedMinutes = 30;
const phases = ['Find your thing', 'Make it fit', 'Your next steps'];
const emptyQuiz: AdaptiveJourney = {
  step: 0,
  turns: [category],
  minutesPerWeek: null,
  startDate: null,
};

function startChoices(savedDate: string | null) {
  const now = new Date();
  const today = localDate(now);
  const daysToMonday = ((8 - now.getDay()) % 7) || 7;
  const choices = new Map<string, string>();
  for (const [date, label] of [
    [today, 'Today'],
    [addDays(today, 1), 'Tomorrow'],
    [addDays(today, daysToMonday), 'Next Monday'],
    [nextJanuaryFirst(now), 'January 1'],
  ]) {
    if (!choices.has(date)) choices.set(date, label);
  }
  if (savedDate && !choices.has(savedDate)) choices.set(savedDate, 'Keep my chosen date');
  return Array.from(choices, ([date, label]) => ({ date, label }));
}

function toAnswers(turns: AdaptiveTurn[]) {
  return turns.flatMap(({ question, dimension, decision, answer, source }) => answer
    ? [{ question, answer, ...(dimension && { dimension }), ...(decision && { decision }), ...(source && { source }) }]
    : []);
}

export default function JourneyFlow() {
  const { journey, update, clear, storageWarning } = useJourney();
  const router = useRouter();
  const [editing, setEditing] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'question' | 'plan' | null>(null);
  const controller = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  const quiz = journey?.adaptive ?? emptyQuiz;
  const { step, minutesPerWeek, startDate, readyAfter, preview, planClarification, resolvedPlanClarification } = quiz;
  const turns = quiz.turns.length ? quiz.turns : emptyQuiz.turns;
  const currentQuestion = turns[step];
  const activePreview = step === QUIZ_PREVIEW_STEP ? preview : undefined;
  const today = localDate();
  const proposedStart = startDate ?? today;
  const pendingAnswer = currentQuestion?.answer && step + 1 < QUIZ_CONVERSATION_LENGTH && !turns[step + 1]
    ? currentQuestion.answer
    : undefined;
  const buildingPlan = busy === 'plan';
  const opening = !journey || editing === null || (Boolean(journey.plan) && !editing);

  useEffect(() => {
    setEditing(new URLSearchParams(window.location.search).has('edit'));
    return () => {
      controller.current?.abort();
      controller.current = null;
    };
  }, []);
  useEffect(() => {
    if (journey?.plan && editing === false) router.replace('/plan');
  }, [journey?.plan, editing, router]);
  useEffect(() => {
    if (!opening) heading.current?.focus();
  }, [opening, step, buildingPlan, planClarification]);
  useEffect(() => {
    if (error) errorBox.current?.focus();
  }, [error]);

  function saveQuiz(next: AdaptiveJourney) {
    update((current) => ({ ...current, adaptive: next }));
  }

  function go(nextStep: number) {
    if (controller.current) return;
    setError('');
    saveQuiz({ ...quiz, turns, step: nextStep, planClarification: undefined });
  }

  function goBack() {
    if (planClarification) return go(QUIZ_QUESTION_COUNT);
    if (step === QUIZ_PREVIEW_STEP && readyAfter !== undefined) return go(readyAfter - 1);
    if (step === readyAfter) return go(QUIZ_PREVIEW_STEP);
    if (step === QUIZ_CONVERSATION_LENGTH) return go(turns.length - 1);
    if (step > QUIZ_CONVERSATION_LENGTH && preview) return go(QUIZ_PREVIEW_STEP);
    go(step - 1);
  }

  async function withRequest(kind: 'question' | 'plan', run: (signal: AbortSignal) => Promise<void>) {
    if (controller.current) return;
    const request = new AbortController();
    controller.current = request;
    setError('');
    setBusy(kind);
    try {
      await run(request.signal);
    } catch (cause) {
      if (!request.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Something went wrong. Please try again.');
      }
    } finally {
      if (controller.current === request) {
        controller.current = null;
        setBusy(null);
      }
    }
  }

  function cancelRequest() {
    controller.current?.abort();
    controller.current = null;
    setBusy(null);
    heading.current?.focus();
  }

  function chooseAnswer(answer: string, source?: AdaptiveTurn['source']) {
    if (controller.current || !currentQuestion || step >= QUIZ_CONVERSATION_LENGTH) return;
    const sameAnswer = currentQuestion.answer === answer && currentQuestion.source === source;
    if (step === 0 && !currentQuestion.answer) track('start');
    setError('');

    if (sameAnswer && (step === QUIZ_CONVERSATION_LENGTH - 1 || turns[step + 1])) {
      const nextStep = step + 1 === readyAfter ? QUIZ_PREVIEW_STEP : step + 1;
      go(nextStep === QUIZ_CONVERSATION_LENGTH && minutesPerWeek !== null && startDate ? QUIZ_QUESTION_COUNT : nextStep);
      return;
    }

    const { question, options, dimension, decision } = currentQuestion;
    const branch = [...turns.slice(0, step), { question, options, dimension, decision, answer, ...(source && { source }) }];
    const next = {
      ...quiz, turns: branch, readyAfter: undefined, preview: undefined,
      planClarification: undefined, resolvedPlanClarification: undefined,
    };
    if (step === QUIZ_CONVERSATION_LENGTH - 1) {
      saveQuiz({ ...next, step: minutesPerWeek !== null && startDate ? QUIZ_QUESTION_COUNT : QUIZ_CONVERSATION_LENGTH });
      return;
    }

    saveQuiz(next);
    void withRequest('question', async (signal) => {
      const result = await postApi<{
        question: Pick<AdaptiveTurn, 'question' | 'options' | 'dimension' | 'decision'>;
        preview?: unknown;
      }>(
        '/api/question',
        { answers: toAnswers(branch), requestId: crypto.randomUUID(), adaptive: true },
        signal,
      );
      if (signal.aborted) return;
      const nextQuestion = result.question;
      if (!nextQuestion || typeof nextQuestion.question !== 'string' || !Array.isArray(nextQuestion.options)
        || (nextQuestion.dimension !== undefined && !questionDimensions.includes(nextQuestion.dimension))
        || (nextQuestion.decision !== undefined && (typeof nextQuestion.decision !== 'string' || !nextQuestion.decision.trim()))
        || nextQuestion.options.length < 3 || nextQuestion.options.length > 4
        || !nextQuestion.options.every((option) => typeof option === 'string' && option.trim())) {
        throw new RequestError('Pal couldn’t read the next question. Try that choice again.', 'INVALID_RESPONSE');
      }
      const turns = [...branch, nextQuestion];
      if (branch.length >= ADAPTIVE_MIN_ANSWERS && isDiscoveryPreview(result.preview)) {
        saveQuiz({ ...next, turns, step: QUIZ_PREVIEW_STEP, readyAfter: branch.length, preview: result.preview });
      } else {
        saveQuiz({ ...next, turns, step: step + 1 });
      }
    });
  }

  function chooseTime(minutes: number) {
    setError('');
    if (!startDate) track('interview_complete');
    saveQuiz({ ...quiz, turns, step: QUIZ_QUESTION_COUNT, minutesPerWeek: minutes, startDate: proposedStart });
  }

  function chooseDate(date: string) {
    setError('');
    saveQuiz({ ...quiz, turns, step: QUIZ_QUESTION_COUNT, startDate: date });
    if (!startDate) track('interview_complete');
  }

  function makePlan(answer?: string) {
    if (controller.current) return;
    if (planClarification && !planClarification.options.some(option => option === answer)) return;
    const answers = toAnswers(turns);
    const acceptedPreview = answers.length === readyAfter ? preview : undefined;
    if (answers.length !== QUIZ_CONVERSATION_LENGTH && !acceptedPreview) return;
    const minutes = minutesPerWeek ?? suggestedMinutes;
    const scheduledQuiz = { ...quiz, turns, minutesPerWeek: minutes, startDate: proposedStart };
    const clarification = planClarification && answer
      ? { question: planClarification.question, answer }
      : resolvedPlanClarification;
    if (!startDate) {
      saveQuiz(scheduledQuiz);
      track('interview_complete');
    }
    void withRequest('plan', async (signal) => {
      const result = await postApi<PlanResultResponse>(
        '/api/plan',
        {
          answers, minutesPerWeek: minutes, startDate: proposedStart, requestId: crypto.randomUUID(), clarify: true, adaptive: true,
          ...(acceptedPreview && { preview: acceptedPreview }),
          ...(clarification && { clarification }),
        },
        signal,
      );
      if (signal.aborted) return;
      if ('clarification' in result && isPlanClarification(result.clarification)) {
        saveQuiz({ ...scheduledQuiz, step: QUIZ_QUESTION_COUNT, planClarification: result.clarification });
        return;
      }
      if (!('plan' in result) || !result.plan) throw new RequestError('Pal couldn’t read your plan. Please try again.', 'INVALID_RESPONSE');
      update((current) => ({
        ...current,
        adaptive: {
          ...scheduledQuiz, step: QUIZ_QUESTION_COUNT, planClarification: undefined,
          resolvedPlanClarification: clarification,
        },
        intake: { ...current.intake, goal: result.plan.title, minutesPerWeek: minutes, startDate: proposedStart },
        plan: result.plan,
      }));
      track('plan_complete');
      setEditing(false);
    });
  }

  function revisitGoal() {
    if (controller.current) return;
    setError('');
    saveQuiz({
      ...quiz, step: 0, turns: turns.slice(0, 1),
      readyAfter: undefined, preview: undefined,
      planClarification: undefined, resolvedPlanClarification: undefined,
    });
  }

  function startOver() {
    if (controller.current) return;
    const message = journey?.plan
      ? 'Clear your answers and the plan stored in this browser?'
      : 'Clear your answers and start over?';
    if (!window.confirm(message)) return;
    clear();
    setError('');
    heading.current?.focus();
    track('clear');
  }

  if (opening) {
    return <>
      <Header minimal />
      <main className="loading-shell" id="main-content">
        <Image loading="eager" src="/pal.png" alt="" width={100} height={100} />
        <p>Finding your place…</p>
      </main>
    </>;
  }

  const phase = step < 2 ? 0 : step < QUIZ_CONVERSATION_LENGTH ? 1 : 2;
  const question = activePreview ? 'Here’s where I’d start.'
    : step === QUIZ_CONVERSATION_LENGTH ? timeQuestion
    : step === QUIZ_CONVERSATION_LENGTH + 1 ? dateQuestion
      : step === QUIZ_QUESTION_COUNT ? (planClarification?.question ?? 'Ready for your plan?')
        : currentQuestion.question;

  return <>
    <Header minimal />
    <main id="main-content" className="journey-layout section-container">
      <aside className="journey-aside">
        <Link href="/" className="back-home"><span aria-hidden="true">←</span> Back to the beginning</Link>
        <div className="journey-side-content">
          <div className="journey-pal">
            <Image loading="eager" src="/pal.png" alt="Pal, your friendly planning companion" width={150} height={150} />
          </div>
          <ol className="phase-list">
            {phases.map((name, index) => (
              <li key={name} className={phase === index ? 'phase-current' : phase > index ? 'phase-done' : ''} aria-current={phase === index ? 'step' : undefined}>
                <span aria-hidden="true">{phase > index ? <Check size={14} /> : index + 1}</span>{name}
              </li>
            ))}
          </ol>
          <div className="aside-note"><Heart size={22} /><p>This is your plan. It only needs to work for you.</p></div>
        </div>
        <div className="save-note">
          <span className="status-dot" />
          {storageWarning ? 'Keep this tab open' : 'Saved in this browser as you go'}
          <small>Pal uses AI to ask your next question and make your plan. <Link href="/privacy">Privacy</Link></small>
        </div>
      </aside>
      <section className="journey-main adaptive-quiz">
        {storageWarning && <div className="notice storage-notice" role="status">{storageWarning}</div>}
        <div className="step-topline">
          <span>{step < QUIZ_CONVERSATION_LENGTH ? `Question ${step + 1}` : planClarification ? 'One final choice' : 'Your next steps'}</span>
        </div>
        {buildingPlan ? (
          <div className="thinking-state">
            <div className="thinking-pal"><Image loading="eager" src="/pal.png" alt="" width={168} height={168} /></div>
            <h1 ref={heading} tabIndex={-1}>Pal’s making your plan…</h1>
            <p>Bringing your answers together and finding a good place to start.</p>
            <button type="button" className="text-button" onClick={cancelRequest}>Back to my answers</button>
          </div>
        ) : (
          <>
            {step === 0 && (
              <div className="mobile-pal-greeting">
                <Image loading="eager" src="/pal.png" alt="" width={56} height={56} />
                <p><strong>Hi, I’m Pal.</strong> Let’s make room for something you care about.</p>
              </div>
            )}
            <h1 key={step} ref={heading} tabIndex={-1} id="quiz-question" className="question-heading">{question}</h1>
            {step === 0 && <p className="form-description">Tap what feels right. Your answer shapes what Pal asks next.</p>}
            {error && <div className="notice error-notice" role="alert" ref={errorBox} tabIndex={-1}>{error}</div>}
            {activePreview && readyAfter !== undefined && (
              <>
                <section className="quiz-preview-card" aria-labelledby="quiz-preview-direction">
                  <Image className="quiz-preview-pal" src="/pal.png" alt="" width={56} height={56} />
                  <div>
                    <h2 id="quiz-preview-direction">{activePreview.direction}</h2>
                    <p>{activePreview.reason}</p>
                  </div>
                  <p className="quiz-preview-move"><strong>First move</strong> {activePreview.firstMove}</p>
                </section>
                <fieldset className="quiz-preview-time">
                  <legend>Time you can give each week</legend>
                  <div>
                    {weeklyChoices.map(minutes => (
                      <label key={minutes}>
                        <input type="radio" name="preview-time" value={minutes}
                          checked={(minutesPerWeek ?? suggestedMinutes) === minutes}
                          onChange={() => saveQuiz({ ...quiz, minutesPerWeek: minutes })} />
                        <span>{minutes} min</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="quiz-preview-date">
                  <p><strong>Start</strong> {proposedStart === today ? 'Today' : formatDate(proposedStart, true)}</p>
                  <button type="button" className="text-button"
                    onClick={() => saveQuiz({ ...quiz, step: QUIZ_CONVERSATION_LENGTH + 1, minutesPerWeek: minutesPerWeek ?? suggestedMinutes })}>
                    Change start date
                  </button>
                </div>
                <div className="quiz-preview-actions">
                  <button type="button" className="button button-primary" onClick={() => makePlan()}>
                    Make my plan <Arrow size={19} />
                  </button>
                  <button type="button" className="button button-outline" onClick={() => go(readyAfter)}>
                    Ask me another question
                  </button>
                </div>
              </>
            )}
            {step < QUIZ_CONVERSATION_LENGTH && (
              <>
                <div className="quiz-next-status" role="status">
                  {busy === 'question' && <p><span className="quiz-thinking-dot" />Pal’s finding the next question…</p>}
                </div>
                <div className={`answer-options quiz-choices${step === 0 ? ' quiz-categories' : ''}`} role="group" aria-labelledby="quiz-question">
                  {currentQuestion.options.map((option) => (
                    <Choice
                      key={option}
                      chosen={currentQuestion.source !== 'written' && currentQuestion.answer === option}
                      locked={busy === 'question'}
                      onClick={() => chooseAnswer(option)}
                    >
                      {option}
                    </Choice>
                  ))}
                </div>
                {allowsWrittenAnswer(step) && (
                  <WrittenAnswer
                    key={step}
                    initialAnswer={currentQuestion.source === 'written' ? currentQuestion.answer : undefined}
                    locked={busy === 'question'}
                    retry={Boolean(error && pendingAnswer && currentQuestion.source === 'written')}
                    onSubmit={(answer) => chooseAnswer(answer, 'written')}
                  />
                )}
                {pendingAnswer && !busy && currentQuestion.source !== 'written' && (
                  <button type="button" className="button button-outline quiz-retry" onClick={() => chooseAnswer(pendingAnswer)}>
                    {error ? 'Try again' : 'Continue with my answer'} <Arrow size={17} />
                  </button>
                )}
              </>
            )}
            {step === QUIZ_CONVERSATION_LENGTH && (
              <div className="answer-options quiz-choices quiz-commitment" role="group" aria-labelledby="quiz-question">
                {weeklyChoices.map((minutes) => (
                  <Choice key={minutes} chosen={minutesPerWeek === minutes} onClick={() => chooseTime(minutes)}>
                    {`${minutes} minutes`}
                  </Choice>
                ))}
              </div>
            )}
            {step === QUIZ_CONVERSATION_LENGTH + 1 && (
              <div className="answer-options quiz-choices quiz-commitment" role="group" aria-labelledby="quiz-question">
                {startChoices(startDate).map(({ date, label }) => (
                  <Choice key={date} chosen={startDate === date} detail={formatDate(date, true)} onClick={() => chooseDate(date)}>
                    {label}
                  </Choice>
                ))}
              </div>
            )}
            {step === QUIZ_QUESTION_COUNT && (planClarification ? (
              <>
                <p className="form-description">One detail will make the plan more useful.</p>
                <div className="answer-options quiz-choices" role="group" aria-labelledby="quiz-question">
                  {planClarification.options.map(option => (
                    <Choice key={option} chosen={false} onClick={() => makePlan(option)}>{option}</Choice>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="quiz-summary">
                  {(resolvedPlanClarification || preview) && <strong>{resolvedPlanClarification?.answer ?? preview?.direction}</strong>}
                  <p>{minutesPerWeek} minutes a week · Starting {formatDate(startDate!, true)}</p>
                </div>
                <button type="button" className="button button-primary" onClick={() => makePlan()}>
                  Make my plan <Arrow size={19} />
                </button>
                <details className="quiz-review">
                  <summary>Review and edit my answers</summary>
                  <ul className="review-list">
                    {turns.map(({ question: prompt, answer }, index) => answer && (
                      <Review key={index} prompt={prompt} onEdit={() => go(index)}>{answer}</Review>
                    ))}
                    <Review prompt={timeQuestion} onEdit={() => go(QUIZ_CONVERSATION_LENGTH)}>{minutesPerWeek} minutes</Review>
                    <Review prompt={dateQuestion} onEdit={() => go(QUIZ_CONVERSATION_LENGTH + 1)}>{formatDate(startDate!)}</Review>
                  </ul>
                  {journey.plan && <button type="button" className="text-button" onClick={revisitGoal}>Ask me new follow-up questions</button>}
                </details>
              </>
            ))}
            <div className="quiz-navigation">
              {busy === 'question'
                ? <button type="button" className="text-button back-button" onClick={cancelRequest}><Arrow size={18} /> Cancel next question</button>
                : step > 0 && <button type="button" className="text-button back-button" onClick={goBack}><Arrow size={18} /> Back</button>}
              {!busy && (Boolean(quiz.turns[0]?.answer) || journey?.intake.goal) && (
                <button type="button" className="text-button" onClick={startOver}>Clear my answers</button>
              )}
            </div>
          </>
        )}
        <p className="mobile-save-note">
          {storageWarning ? 'Keep this tab open. Browser saving is unavailable.' : 'Your answers save in this browser.'} Pal uses AI to ask questions and make your plan. <Link href="/privacy">Privacy</Link>
        </p>
      </section>
    </main>
  </>;
}

function WrittenAnswer({ initialAnswer = '', locked, retry, onSubmit }: {
  initialAnswer?: string;
  locked: boolean;
  retry: boolean;
  onSubmit: (answer: string) => void;
}) {
  const [text, setText] = useState(initialAnswer);
  const answer = text.trim();
  const canSubmit = !locked && isSingleLineAnswer(answer)
    && answer.length >= WRITTEN_ANSWER_MIN_LENGTH && answer.length <= WRITTEN_ANSWER_LIMIT;

  return (
    <form className="quiz-written-answer" onSubmit={(event) => {
      event.preventDefault();
      if (canSubmit) onSubmit(answer);
    }}>
      <label id="quiz-written-label" htmlFor="quiz-written-answer">Or answer in one sentence</label>
      <div className="quiz-written-controls">
        <input
          id="quiz-written-answer"
          type="text"
          autoComplete="off"
          enterKeyHint="go"
          maxLength={WRITTEN_ANSWER_LIMIT}
          aria-labelledby="quiz-written-label quiz-question"
          aria-describedby="quiz-written-hint"
          value={text}
          readOnly={locked}
          onChange={(event) => setText(event.target.value.replace(/[\r\n\u2028\u2029]+/gu, ' '))}
        />
        <button type="submit" className="button button-outline" disabled={!canSubmit}>
          {retry && answer === initialAnswer ? 'Try again' : 'Use my answer'} <Arrow size={17} />
        </button>
      </div>
      <p id="quiz-written-hint">Up to {WRITTEN_ANSWER_LIMIT} characters. Leave out names, addresses, and other private details.</p>
    </form>
  );
}

function Choice({ children, chosen, detail, locked, onClick }: {
  children: string;
  chosen: boolean;
  detail?: string;
  locked?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={chosen ? 'selected' : ''} aria-disabled={locked || undefined} onClick={onClick}>
      <span className="quiz-choice-label">{children}<small className="sr-only">{chosen ? ' (your answer)' : ''}</small></span>
      {detail && <span className="quiz-choice-date">{detail}</span>}
      {chosen ? <Check size={17} /> : <Arrow size={17} />}
    </button>
  );
}

function Review({ prompt, children, onEdit }: {
  prompt: string;
  children: React.ReactNode;
  onEdit: () => void;
}) {
  return (
    <li className="review-item">
      <div><p>{prompt}</p><strong>{children}</strong></div>
      <button type="button" className="text-button" onClick={onEdit}>Edit<span className="sr-only"> answer to {prompt}</span></button>
    </li>
  );
}
