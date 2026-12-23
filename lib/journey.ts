'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { validWorkshop, validCompanion } from './workshop';
import { isQuickInput } from './quick-plan';
import { validGoal } from './goal';
import { localDate } from './dates';
import { normalizeResourceQuery, safeResourceUrl } from './resources';
import { ADAPTIVE_MIN_ANSWERS, allowsWrittenAnswer, isDiscoveryPreview, isPlanClarification, isResolvedPlanClarification, isSingleLineAnswer, questionDimensions, LEGACY_QUIZ_CONVERSATION_LENGTH, QUIZ_CONVERSATION_LENGTH, QUIZ_PREVIEW_STEP, WRITTEN_ANSWER_LIMIT, WRITTEN_ANSWER_MIN_LENGTH } from './quiz';
import { contextFields } from './types';
import type { AdaptiveJourney, SavedJourney } from './types';
import { isYearProgress } from './year-progress';

const STORAGE_KEY = 'resolutionpal.journey.v1';
let memoryJourney: SavedJourney | null = null;
let memoryWriteFailed = false;
// Once confirmed, late API responses in this document must not restore the old journey.
let resetting = false;

function retireJourney() {
  resetting = true;
  memoryJourney = null;
  memoryWriteFailed = false;
}

/** Follow a successful reset with a full navigation to discard any active requests. */
export function resetJourney(): boolean {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) !== null) return false;
    } catch {
      // Storage is disabled. There is only an in-memory journey to discard.
    }
  }
  retireJourney();
  return true;
}

export function watchJourneyReset() {
  function onStorage(event: StorageEvent) {
    if (event.key === STORAGE_KEY && event.newValue === null) {
      // Another tab cleared the shared draft. Retire this tab's stale editor too.
      retireJourney();
      window.location.replace('/');
    }
  }
  function onPageShow(event: PageTransitionEvent) {
    // Going Back can otherwise revive a pre-reset page from the browser cache.
    if (resetting && event.persisted) window.location.replace('/');
  }
  window.addEventListener('storage', onStorage);
  window.addEventListener('pageshow', onPageShow);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('pageshow', onPageShow);
  };
}

export function newJourney(): SavedJourney {
  return {
    version: 1, updatedAt: new Date().toISOString(), step: 0,
    intake: { goal: '', motivation: '', success: '', baseline: '', obstacle: '', minutesPerWeek: 60, startDate: localDate() },
    questions: [], answers: {}, plan: null,
  };
}
export function hasQuizDraft(journey: SavedJourney | null) {
  return Boolean(journey?.workshop?.turns[0]?.answer || journey?.adaptive?.turns[0]?.answer);
}

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function validAdaptive(value: unknown, conversationLength: number): value is AdaptiveJourney {
  if (!value || typeof value !== 'object') return false;
  const { step, turns, minutesPerWeek, startDate, readyAfter, preview, planClarification, resolvedPlanClarification } = value as AdaptiveJourney;
  const reviewStep = conversationLength + 2;
  const previewStep = conversationLength === QUIZ_CONVERSATION_LENGTH && step === QUIZ_PREVIEW_STEP;
  if (!Number.isInteger(step) || step < 0 || (!previewStep && step > reviewStep) || !Array.isArray(turns) || turns.length > conversationLength) return false;
  if (minutesPerWeek !== null && (!Number.isInteger(minutesPerWeek) || minutesPerWeek < 5 || minutesPerWeek > 1200)) return false;
  if (startDate !== null && !isDate(startDate)) return false;
  const answered = turns.filter(turn => Boolean(turn?.answer)).length;
  const previewReady = conversationLength === QUIZ_CONVERSATION_LENGTH && readyAfter !== undefined
    && Number.isInteger(readyAfter) && readyAfter >= ADAPTIVE_MIN_ANSWERS && readyAfter < conversationLength
    && answered === readyAfter && turns.length === readyAfter + 1 && isDiscoveryPreview(preview);
  if ((previewStep || readyAfter !== undefined || preview !== undefined) && !previewReady) return false;
  const ready = answered === conversationLength || previewReady;
  if (step < conversationLength && step > 0 && turns.length <= step) return false;
  if (step >= conversationLength && !ready) return false;
  if (!previewStep && step > conversationLength && minutesPerWeek === null) return false;
  if (step === reviewStep && startDate === null) return false;
  if (planClarification !== undefined && (step !== reviewStep || !isPlanClarification(planClarification))) return false;
  if (resolvedPlanClarification !== undefined && (!isResolvedPlanClarification(resolvedPlanClarification)
      || !ready)) return false;
  return turns.every((turn, index) => {
    if (!turn || typeof turn.question !== 'string' || !turn.question.trim()) return false;
    if (turn.dimension !== undefined && !questionDimensions.includes(turn.dimension)) return false;
    if (turn.decision !== undefined && (typeof turn.decision !== 'string' || !turn.decision.trim() || turn.decision.length > 180)) return false;
    if (!Array.isArray(turn.options) || turn.options.length < 2 || turn.options.length > 12) return false;
    if (!turn.options.every(option => typeof option === 'string' && option.trim())) return false;
    if (turn.answer === undefined) {
      return turn.source === undefined && index === turns.length - 1 && (index >= step || (previewReady && index === readyAfter));
    }
    if (turn.source === 'written') {
      return allowsWrittenAnswer(index)
        && typeof turn.answer === 'string'
        && turn.answer.trim().length >= WRITTEN_ANSWER_MIN_LENGTH
        && turn.answer.length <= WRITTEN_ANSWER_LIMIT
        && isSingleLineAnswer(turn.answer);
    }
    return turn.source === undefined && turn.options.includes(turn.answer);
  });
}

function validSaved(value: unknown): value is SavedJourney {
  if (!value || typeof value !== 'object') return false;
  const j = value as SavedJourney;
  if (typeof j.updatedAt !== 'string' || !Number.isFinite(Date.parse(j.updatedAt))) return false;
  if (j.version !== 1 || !j.intake || !Number.isInteger(j.step) || j.step < 0 || j.step > 6 || !Array.isArray(j.questions) || !j.answers || typeof j.answers !== 'object') return false;
  if (!['goal', 'motivation', 'success', 'baseline', 'obstacle', 'startDate'].every(k => typeof j.intake[k as keyof typeof j.intake] === 'string')) return false;
  if (!Number.isFinite(j.intake.minutesPerWeek) || !isDate(j.intake.startDate)) return false;
  if (!j.questions.every(q => q && typeof q.id === 'string' && typeof q.question === 'string' && Array.isArray(q.options) && q.options.every(o => typeof o === 'string'))) return false;
  if (!Object.values(j.answers).every(a => typeof a === 'string')) return false;
  if (j.plan) {
    const p = j.plan;
    if (p.context !== undefined && (!p.context || typeof p.context !== 'object' || Array.isArray(p.context)
      || Object.entries(p.context).some(([k,v]) => !contextFields.some(field => field === k)
        || typeof v !== 'string' || !isSingleLineAnswer(v) || v.length > 240))) return false;
    if (!['title', 'resolution', 'why', 'successMeasure', 'minimumVersion', 'obstaclePlan', 'reflection', 'encouragement'].every(k => typeof p[k as keyof typeof p] === 'string')) return false;
    if (!Array.isArray(p.firstWeek) || !Array.isArray(p.weeklyRoutine) || !Array.isArray(p.milestones)) return false;
    if (p.firstWeekProgress !== undefined) {
      const progress = p.firstWeekProgress;
      if (!progress || !Array.isArray(progress.completed)
        || new Set(progress.completed).size !== progress.completed.length
        || progress.completed.some(index => !Number.isInteger(index) || index < 0 || index >= p.firstWeek.length)
        || (progress.smallerTried !== undefined && typeof progress.smallerTried !== 'boolean')
        || [progress.firstStepOn, progress.firstPracticeOn, progress.smallerTriedOn].some(date => date !== undefined && !isDate(date))) return false;
    }
    if (p.resourceBrief !== undefined && p.resourceBrief !== null) {
      const { title, purpose, query, scope, actionIndex } = p.resourceBrief;
      if (typeof title !== 'string' || typeof purpose !== 'string' || typeof query !== 'string'
        || !normalizeResourceQuery(query) || (scope !== 'nearby' && scope !== 'anywhere')
        || (actionIndex !== undefined && (!Number.isInteger(actionIndex) || actionIndex < 0 || actionIndex >= p.firstWeek.length))) return false;
    }
    if (p.chosenResource !== undefined && (!p.chosenResource || typeof p.chosenResource.title !== 'string'
      || typeof p.chosenResource.sourceUrl !== 'string' || !safeResourceUrl(p.chosenResource.sourceUrl))) return false;
    if (p.firstSession !== undefined) {
      const session = p.firstSession;
      if (!session || !Array.isArray(session.steps) || session.steps.length < 2 || session.steps.length > 3
        || !session.steps.every(step => typeof step === 'string' && !!step.trim() && step.length <= 180)
        || typeof session.doneWhen !== 'string' || !session.doneWhen.trim() || session.doneWhen.length > 180
        || !session.adjustIf || typeof session.adjustIf.signal !== 'string' || !session.adjustIf.signal.trim()
        || session.adjustIf.signal.length > 140
        || typeof session.adjustIf.change !== 'string' || !session.adjustIf.change.trim() || session.adjustIf.change.length > 180
        || !p.firstWeek.some(action => action?.kind === 'practice')) return false;
    }
    if (p.yearPath !== undefined && p.yearPath !== null) {
      const { stages } = p.yearPath;
      if (!Array.isArray(stages) || stages.length < 2 || stages.length > 12
        || stages.at(-1)?.throughMonth !== 12
        || !stages.every((stage, index) => stage && Number.isInteger(stage.throughMonth)
          && stage.throughMonth > (stages[index - 1]?.throughMonth ?? 0) && stage.throughMonth <= 12
          && [stage.title, stage.detail, stage.check].every(value => typeof value === 'string' && !!value.trim())
          && [stage.nextAttempt, stage.adjustment].every(value => value === undefined
            || (typeof value === 'string' && !!value.trim() && value.length <= 150)))) return false;
    }
    if (p.practiceGuide !== undefined && (!Array.isArray(p.practiceGuide) || p.practiceGuide.length !== 2
      || !p.practiceGuide.every(tip => tip && typeof tip.title === 'string' && typeof tip.detail === 'string'))) return false;
    if (p.maintenance !== undefined && (!p.maintenance
      || typeof p.maintenance.checkIn !== 'string' || typeof p.maintenance.adjust !== 'string')) return false;
    if (!p.firstWeek.every(a => typeof a.title === 'string' && typeof a.detail === 'string' && typeof a.minutes === 'number')) return false;
    if (!p.weeklyRoutine.every(a => typeof a.action === 'string' && typeof a.frequency === 'string' && typeof a.minutesPerWeek === 'number')) return false;
    if (!p.milestones.every(a => [30, 60, 90].includes(a.day) && typeof a.title === 'string' && typeof a.detail === 'string')) return false;
  }
  return true;
}
/** An unpersisted change remains authoritative for this tab across route remounts. */
export function readJourney(): SavedJourney | null {
  if (resetting) return null;
  if (memoryWriteFailed && memoryJourney) return memoryJourney;
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (!saved) return memoryJourney;
  const parsed: unknown = JSON.parse(saved);
  if (!validSaved(parsed)) return memoryJourney;
  if (memoryJourney && Date.parse(memoryJourney.updatedAt) >= Date.parse(parsed.updatedAt)) return memoryJourney;
  if (parsed.plan?.lastSessionDay !== undefined && !isDate(parsed.plan.lastSessionDay)) delete parsed.plan.lastSessionDay;
  if (parsed.plan?.yearProgress !== undefined && !isYearProgress(parsed.plan.yearProgress, parsed.plan.yearPath)) {
    delete parsed.plan.yearProgress;
  }
  if (parsed.workshop && !validWorkshop(parsed.workshop)) delete parsed.workshop;
  if (parsed.plan?.goal && !validGoal(parsed.plan.goal, parsed.intake.minutesPerWeek)) delete parsed.plan.goal;
  if (parsed.plan?.companion && !validCompanion(parsed.plan.companion)) delete parsed.plan.companion;
  if (parsed.quick && !isQuickInput(parsed.quick)) delete parsed.quick;
  if (parsed.quickDraft && (!isQuickInput(parsed.quickDraft.input) || ![2, 3].includes(parsed.quickDraft.step))) delete parsed.quickDraft;
  const adaptive: unknown = parsed.adaptive;
  if (!validAdaptive(adaptive, QUIZ_CONVERSATION_LENGTH)) {
    if (validAdaptive(adaptive, LEGACY_QUIZ_CONVERSATION_LENGTH)) {
      // Older drafts at time, date, or review still need the four new adaptive questions.
      parsed.adaptive = { ...adaptive, step: LEGACY_QUIZ_CONVERSATION_LENGTH - 1 };
    } else {
      delete parsed.adaptive;
    }
  }
  return parsed;
}
export function persistJourney(journey: SavedJourney): boolean {
  if (resetting) return false;
  memoryJourney = journey;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(journey));
    memoryWriteFailed = false;
    return true;
  } catch {
    memoryWriteFailed = true;
    return false;
  }
}
export function useJourney() {
  const [journey, setJourney] = useState<SavedJourney | null>(null);
  const [storageWarning, setStorageWarning] = useState('');
  const edited = useRef(false);
  useEffect(() => {
    try { setJourney(readJourney() ?? newJourney()); }
    catch { setJourney(memoryJourney ?? newJourney()); setStorageWarning('This browser could not load your saved draft. You can still make a plan, but keep this tab open.'); }
  }, []);
  useEffect(() => {
    // Opening a route should never write a blank draft over an unreadable or just-cleared one.
    if (!journey || resetting || (!edited.current && !memoryWriteFailed)) return;
    if (persistJourney(journey)) setStorageWarning('');
    else setStorageWarning('Your browser could not save this plan. Keep this tab open, then copy or print your finished plan.');
  }, [journey]);
  const update = useCallback((change: (current: SavedJourney) => SavedJourney) => {
    if (resetting) return;
    edited.current = true;
    setJourney(current => current ? { ...change(current), updatedAt: new Date().toISOString() } : current);
  }, []);
  const clear = useCallback(() => {
    try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* Keep the in-memory reset usable. */ }
    memoryJourney = newJourney();
    memoryWriteFailed = true;
    setJourney(memoryJourney);
  }, []);
  return { journey, update, clear, storageWarning };
}
