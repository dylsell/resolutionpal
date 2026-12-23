import type { Focus } from './focus';
import { setTally, goalLabel, validGoal, validTallies, type Goal, type Tally, type Vision } from './goal';
import {
  contextFields,
  type AdaptiveJourney,
  type AdaptiveTurn,
  type PlanContext,
  type ResolutionPlan,
  type SavedJourney,
} from './types';
import type { ResourceBrief } from './resources';
import { addDays, localDate } from './dates';
import { allowsWrittenAnswer, questionDimensions, isSingleLineAnswer } from './quiz';

// The time budget and calendar choice are two separate questions.
export const MIN_DISCOVERY = 10;
export const MAX_DISCOVERY = 18;
export const TIME_AFTER = 3;
export const objects = [
  'shoe',
  'book',
  'paint',
  'heart',
  'plant',
  'coin',
  'gift',
  'hat',
  'clock',
  'robot',
  'target',
  'star',
] as const;
export type ObjectId = (typeof objects)[number];
export const topics = [
  'Move more',
  'Read or learn',
  'Make something',
  'Connect more',
  'Find calm',
  'Work & money',
  'Surprise me',
];
export const first: Turn = {
  question: 'What would you like more of in your life?',
  options: topics,
  reaction: 'Hi, I’m Pal! Let’s find something you’ll look forward to.',
};
export type Turn = AdaptiveTurn & {
  focus?: Focus;
  facts?: import('./workshop-schema').Citation[];
  targets?: Goal[];
  visions?: Vision[];
  art?: ObjectId[];
  hatIdea?: string;
  reaction?: string;
  prop?: ObjectId;
  style?: 'matchup' | 'moment' | 'choice';
};
export type Ready = { ready: true; reaction: string; resource: ResourceBrief | null };
export type TurnResponse = Ready | { ready: false; question: Turn };
export type Workshop = {
  guided?: true;
  ambitionFirst?: true;
  turns: Turn[];
  minutes?: number;
  date?: string;
  ready?: Ready;
  page: 'answer' | 'time' | 'date' | 'review';
  position: number;
};
export type Revision = {
  goal?: Goal;
  intent: 'idea' | 'easier' | 'bigger' | 'first';
  title: string;
  resolution: string;
  start: string;
};
export const outcomes = ['full', 'little', 'stuck', 'change'] as const;
export type Weekly = {
  viaMeter?: true;
  day: string;
  outcome: (typeof outcomes)[number];
  suggestion?: string;
};
export type Companion = {
  tallies?: Tally[];
  pin?: ObjectId;
  accepted?: boolean;
  weeks?: Weekly[];
  finished?: boolean;
};

export function blank(): Workshop {
  return { guided: true, ambitionFirst: true, turns: [first], position: 0, page: 'answer' };
}
export function written(i: number) {
  return allowsWrittenAnswer(i) || i === 12 || i === 16;
}
// Count every prompt that offers text, even if a suggestion is tapped.
// Time and date are always choices. Budget against the shortest possible
// finished interview at this point, never against a hoped-for 20 turns.
const openDimensions = new Set([
  'outcome',
  'role',
  'skill',
  'application',
  'enjoyment',
  'personal_value',
  'setting',
  'commitment',
  'budget',
  'resources',
  'friction',
  'method',
]);
export function openAt(turns: { dimension?: string }[], index: number) {
  let used = 0;
  for (let i = 0; i <= index; i++) {
    const eligible =
      i === 0 ||
      openDimensions.has(turns[i]?.dimension ?? '') ||
      (turns[i]?.dimension === 'cue' && turns.slice(0, i).some((t) => t.dimension === 'budget'));
    const limit = Math.floor((3 * (Math.max(MIN_DISCOVERY, i + 1) + 2)) / 5);
    const open = eligible && used < limit;
    if (i === index) return open;
    if (open) used++;
  }
  return false;
}
// On explicit request, reuse the opening of a pre-3.4 draft without
// treating its suggested targets or roadmap as personal information.
export function deepen(state: Workshop): Workshop {
  const next = blank();
  const turns: Turn[] = [];
  for (const t of state.turns) {
    if (
      !t.answer ||
      turns.length >= 6 ||
      t.dimension === 'vision' ||
      t.dimension === 'horizon' ||
      (t.source && !openAt(state.turns, turns.length))
    )
      break;
    const { focus: _focus, facts: _facts, ...turn } = t;
    turns.push(turn);
  }
  return turns.length ? { ...next, turns, position: turns.length - 1 } : next;
}

export function chosenFocus(turns: Turn[]) {
  return turns.findLast((t) => t.focus)?.focus;
}
export function chosenVision(turns: Turn[]) {
  const turn = turns.find((t) => t.visions && t.answer && !t.source);
  return turn?.visions?.find((v) => v.title === turn.answer);
}
// Old drafts keep their existing budget step. New interviews ask for
// time immediately after the year choice, even when discovery ran longer.
export function budgetAfter(state: Pick<Workshop, 'turns' | 'ambitionFirst'>) {
  if (!state.ambitionFirst) return TIME_AFTER;
  const vision = state.turns.findIndex((t) => t.dimension === 'vision');
  return vision === -1 ? MAX_DISCOVERY - 1 : vision + 1;
}
export function chosenGoal(turns: Turn[]) {
  for (const t of turns) {
    if (!t.answer || t.source || !t.targets) continue;
    const goal = t.targets.find((g) => goalLabel(g) === t.answer);
    if (goal) return goal;
  }
}
export function answers(turns: Turn[]) {
  return turns.flatMap(({ question, answer, dimension, decision, source }) =>
    answer ? [{ question, answer, dimension, decision, ...(source && { source }) }] : [],
  );
}
// Preserve the user's words separately from generated advice. This summary
// deliberately excludes location searches, questions and unchosen options.
export function planContext(turns: Pick<AdaptiveTurn, 'answer' | 'dimension'>[], focus?: Focus): PlanContext {
  const result: PlanContext = {};
  const response = (dimension: string) => turns.findLast((t) => t.dimension === dimension)?.answer;
  for (const key of contextFields) {
    const value =
      key === 'motivation'
        ? (response('personal_value') ?? focus?.reason ?? response('enjoyment'))
        : response(key);
    if (value) result[key] = value.replace(/[\r\n\u2028\u2029]+/gu, ' ');
  }
  return result;
}

export function fromLegacy(old?: AdaptiveJourney): Workshop {
  if (!old?.turns[0]) return blank();
  const unanswered = old.turns.findIndex((t) => !t.answer);
  const turns = old.turns.slice(0, unanswered < 0 ? old.turns.length : unanswered + 1);
  const position = Math.min(old.step, turns.length - 1);
  const minutes = old.minutesPerWeek ?? undefined;
  return { turns, position, minutes, page: !minutes && position >= TIME_AFTER ? 'time' : 'answer' };
}
export function changeAnswer(state: Workshop, answer: string, source?: 'written'): Workshop {
  const { turns, position: i } = state;
  if (answer === turns[i].answer && source === turns[i].source && (turns[i + 1] || state.ready)) {
    return {
      ...state,
      position: turns[i + 1] ? i + 1 : i,
      page: state.ready && !turns[i + 1] ? (state.date ? 'review' : 'date') : 'answer',
    };
  }
  const next = [...turns.slice(0, i), { ...turns[i], answer, source }];
  const budgetAt = budgetAfter({ ...state, turns: next });
  const minutes = state.ambitionFirst && i < budgetAt ? undefined : state.minutes;
  return {
    guided: state.guided,
    ambitionFirst: state.ambitionFirst,
    turns: next,
    position: i,
    minutes,
    page: !minutes && next.length >= budgetAt ? 'time' : 'answer',
  };
}
export function validWorkshop(w: Workshop) {
  if (
    !w ||
    !Array.isArray(w.turns) ||
    !w.turns.length ||
    w.turns.length > MAX_DISCOVERY ||
    !Number.isInteger(w.position) ||
    !w.turns[w.position] ||
    !['answer', 'time', 'date', 'review'].includes(w.page) ||
    (w.minutes !== undefined && (!Number.isInteger(w.minutes) || w.minutes < 5 || w.minutes > 10080)) ||
    (w.date !== undefined &&
      (typeof w.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(w.date) || addDays(w.date, 0) !== w.date))
  )
    return false;
  if (
    !w.turns.every(
      (t, i) =>
        t &&
        typeof t.question === 'string' &&
        Array.isArray(t.options) &&
        t.options.length > 1 &&
        t.options.every((o) => typeof o === 'string') &&
        (!t.dimension || questionDimensions.includes(t.dimension)) &&
        (!t.focus ||
          (['activity', 'skill', 'work_skill'].includes(t.focus.kind) &&
            [t.focus.subject, t.focus.role, t.focus.application, t.focus.reason].every(
              (v) => v === null || (typeof v === 'string' && v.length <= 90),
            ))) &&
        (t.facts === undefined ||
          (Array.isArray(t.facts) &&
            t.facts.length <= 10 &&
            t.facts.every(
              (f) =>
                f &&
                typeof f.factor === 'string' &&
                typeof f.quote === 'string' &&
                f.quote.length <= 90 &&
                Number.isInteger(f.turn) &&
                f.turn >= 1 &&
                f.turn <= i,
            ))) &&
        (t.visions === undefined ||
          (Array.isArray(t.visions) &&
            t.dimension === 'vision' &&
            t.visions.length === t.options.length &&
            t.visions.every(
              (v, i) =>
                v &&
                v.title === t.options[i] &&
                ['series', 'practice', 'milestone', 'single'].includes(v.kind) &&
                ['resources', 'setting', 'none'].includes(v.prerequisite),
            ))) &&
        (t.targets === undefined ||
          (t.dimension === 'horizon' &&
            Array.isArray(t.targets) &&
            t.targets.length === t.options.length &&
            t.targets.every((g, i) => validGoal(g, w.minutes ?? 0) && goalLabel(g) === t.options[i]))) &&
        (!t.art || (Array.isArray(t.art) && t.art.every((item) => objects.includes(item)))) &&
        (!t.hatIdea || t.options.includes(t.hatIdea)) &&
        (!t.prop || objects.includes(t.prop)) &&
        (t.reaction === undefined || typeof t.reaction === 'string') &&
        (t.answer === undefined
          ? i === w.turns.length - 1
          : typeof t.answer === 'string' &&
            (t.source === 'written'
              ? (w.guided ? openAt(w.turns, i) : written(i)) &&
                !!t.answer.trim() &&
                isSingleLineAnswer(t.answer) &&
                t.answer.length <= 240
              : t.options.includes(t.answer))),
    )
  )
    return false;
  if (
    w.ready &&
    (!w.ready.ready ||
      typeof w.ready.reaction !== 'string' ||
      !w.minutes ||
      answers(w.turns).length < MIN_DISCOVERY ||
      (w.ready.resource &&
        (typeof w.ready.resource.query !== 'string' ||
          typeof w.ready.resource.title !== 'string' ||
          typeof w.ready.resource.purpose !== 'string')))
  )
    return false;
  return w.page === 'answer' || w.page === 'time' || (!!w.ready && (w.page === 'date' || !!w.date));
}
export function completedGoal(plan: ResolutionPlan) {
  return !!(
    plan.companion?.finished ||
    (plan.yearPath &&
      plan.yearProgress?.checkIns.filter((c) => c.outcome === 'met').length === plan.yearPath.stages.length)
  );
}
export function weekOf(start: string, day: string) {
  return Math.floor((Date.parse(day) - Date.parse(start)) / 604800000);
}
export function recordWeek(
  plan: ResolutionPlan,
  start: string,
  outcome: Weekly['outcome'],
  day = localDate(),
): Companion {
  const week = weekOf(start, day);
  const weeks = plan.companion?.weeks?.filter((w) => weekOf(start, w.day) !== week) ?? [];
  return { ...plan.companion, accepted: true, weeks: [...weeks, { day, outcome }] };
}
// A counted day or finished unit is itself a check-in. Correcting a
// number must not erase an explicit reflection or move an older week to today.
export function logUnits(
  plan: ResolutionPlan,
  start: string,
  week: number,
  amount: number,
  today = localDate(),
): Companion {
  const current = plan.companion ?? {};
  const previous = current.tallies ?? [];
  const index = weekOf(start, today);
  if (
    !plan.goal ||
    plan.goal.kind === 'once' ||
    week > index ||
    (plan.goal.kind === 'weeks' && (amount > 7 || week >= 52))
  )
    return current;
  const tallies = setTally(previous, week, amount);
  if (tallies === previous) return current;
  const weeks = current.weeks ?? [];
  const other = weeks.filter((w) => weekOf(start, w.day) !== week);
  const existing = weeks.find((w) => weekOf(start, w.day) === week);
  if (!amount) return { ...current, tallies, weeks: existing?.viaMeter ? other : weeks };
  if (
    existing &&
    !existing.viaMeter &&
    (week !== index || amount <= (previous.find((v) => v.week === week)?.amount ?? 0))
  )
    return { ...current, tallies };
  const day = week === index ? today : (existing?.day ?? addDays(start, 7 * week));
  other.push({ day, outcome: 'full', viaMeter: true });
  return { ...current, accepted: true, tallies, weeks: other.sort((a, b) => a.day.localeCompare(b.day)) };
}

export function validCompanion(value: Companion) {
  return (
    value &&
    typeof value === 'object' &&
    (!value.pin || objects.includes(value.pin)) &&
    (value.accepted === undefined || typeof value.accepted === 'boolean') &&
    (value.finished === undefined || typeof value.finished === 'boolean') &&
    (value.tallies === undefined || validTallies(value.tallies)) &&
    (value.weeks === undefined ||
      (Array.isArray(value.weeks) &&
        value.weeks.every(
          (w) =>
            w &&
            outcomes.includes(w.outcome) &&
            typeof w.day === 'string' &&
            /^\d{4}-\d\d-\d\d$/.test(w.day) &&
            addDays(w.day, 0) === w.day &&
            (w.suggestion === undefined || typeof w.suggestion === 'string'),
        )))
  );
}
export function requestPlan(w: Workshop, revision?: Revision) {
  return {
    workshop: true,
    answers: answers(w.turns),
    guided: w.guided,
    focus: chosenFocus(w.turns),
    goal: chosenGoal(w.turns),
    vision: chosenVision(w.turns),
    minutesPerWeek: w.minutes,
    startDate: w.date,
    revision,
    requestId: crypto.randomUUID(),
  };
}
export function savePitch(current: SavedJourney, w: Workshop, plan: ResolutionPlan): SavedJourney {
  return {
    ...current,
    workshop: w,
    quick: undefined,
    quickDraft: undefined,
    adaptive: undefined,
    plan: { ...plan, companion: { accepted: false } },
    intake: { ...current.intake, goal: plan.title, startDate: w.date!, minutesPerWeek: w.minutes! },
  };
}
