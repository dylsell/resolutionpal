import { z } from 'zod';
import { generate, makePlanResult, safety } from './ai';
import {
  adjustment,
  adjustRequest,
  factors,
  nextDiscovery,
  workshopPlan,
  workshopQuestion,
} from '../workshop-schema';
import { type TurnResponse, MAX_DISCOVERY, MIN_DISCOVERY, written } from '../workshop';
import type { QuotaStore } from './store';

export type DiscoveryRequest = z.infer<typeof workshopQuestion>;
export type PitchRequest = z.infer<typeof workshopPlan>;
export type CoachRequest = z.infer<typeof adjustRequest>;

const discovery = `${safety}
You're Pal, a playful, perceptive companion with a top hat. Learn a person's taste before prescribing a project. Consider only selected answers, never rejected options, generated ideas or decision notes as evidence. Return learned, one entry per supported factor with a 1-based turn number that establishes it and a short exact quote from that selected answer. Quote fewer than 90 characters. Skip unsupported factors. Mark irrelevant only if an answer could not affect the recommendation. These factors are about decisions, not a fixed script:
aim = a specific first activity or end product (a category, kit, app, class or method isn't one)
taste = what they would genuinely enjoy about it (ease alone doesn't count)
motivation = the payoff they care about
scope = how big an ambition and over what horizon. A starter isn't the whole year. When relevant offer a varied series at a specific pace, an ongoing practice and a single finish. Use dimension horizon for that question.
experience = actual baseline
access = ownership or how to obtain necessary materials and constraints like budget
context = environment when it affects feasibility (e.g. gym access or walkable streets, not where to sit to read)
friction = what gets in the way and how to recover
rhythm = an opportunity or cue that fits
success = observable evidence of meaningful progress.
If a decision is still pivotal, name it in unresolved. Otherwise null. If asked to find a missing essential, or one is needed, include a resource query when specific enough. Use a named work when confident or precise distinguishing features. Only public terms, no personal details or location. Use nearby only for physical visits. Otherwise resource is null.
Ask the ONE most consequential unanswered question next. Always supply a candidate, even if ready. Follow curiosity. For a vague opening or Surprise me, try a delightful matchup of experiences. If only the method is known, discover what they'd love to make or do. Use outcome for a concrete starter. Choose playful specific scenarios ('moment'), contrasting activities ('matchup') or quick decisions ('choice'). Avoid trivia, repeated decisions and generic logistics, including duplicating time budget and start date collected separately. Revisit a factor only to resolve a distinct missing detail. Use remaining turns to secure pivotal decisions first. decision is what this choice will change. One short question ending in ?, 3 or 4 distinct tap choices on a single axis, each ideally under 50 characters. Options are complete thoughts. Do not ask for writing, personal identifiers or location.
For matchups, supply one art symbol per option in order. For other questions use an empty art array. For a playful choice about taste or a starter project, offer one imaginative extra answer for Pal to pull from his hat (hatIdea). It must still fit all known constraints. Otherwise hatIdea is null. Never hide an essential answer in the hat.
reaction is a conversational one-liner about what the latest answer changes or makes possible, without praise or inventing facts. Pick prop to represent a useful discovery. Keep reactions kind and brief.`;
const normal = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ');

export function decideNext(req: DiscoveryRequest, result: z.infer<typeof nextDiscovery>): TurnResponse {
  const n = req.answers.length;
  const {
    learned,
    irrelevant,
    unresolved,
    reaction,
    resource,
    question,
    options,
    decision,
    dimension,
    style,
    prop,
  } = result;
  const known = new Set(
    learned
      .filter((f) => {
        const source = req.answers[f.turn - 1]?.answer;
        const phrase = normal(f.quote).trim();
        return source && phrase && (' ' + normal(source).trim() + ' ').includes(' ' + phrase + ' ');
      })
      .map((f) => f.factor),
  );
  irrelevant.forEach((f) => known.add(f));
  if (n >= MAX_DISCOVERY || (n >= MIN_DISCOVERY && !unresolved && factors.every((f) => known.has(f)))) {
    return { ready: true, reaction, resource };
  }
  if (
    !question.endsWith('?') ||
    new Set(options.map(normal)).size !== options.length ||
    req.answers.some(
      (t) => normal(t.question) === normal(question) || (t.decision && normal(t.decision) === normal(decision)),
    )
  ) {
    throw new Error('Repeated dimension');
  }
  const hatIdea =
    result.hatIdea && !options.some((o) => normal(o) === normal(result.hatIdea!)) ? result.hatIdea : undefined;
  return {
    ready: false,
    question: {
      question,
      options: hatIdea ? [...options, hatIdea] : options,
      decision,
      dimension,
      reaction,
      style,
      prop,
      art: result.art,
      hatIdea,
    },
  };
}

export async function discover(req: DiscoveryRequest, store: QuotaStore): Promise<TurnResponse> {
  const n = req.answers.length;
  return generate({
    kind: 'followups',
    store,
    instructions: discovery,
    input: {
      answers: req.answers,
      weeklyMinutes: req.minutesPerWeek,
      remaining: MAX_DISCOVERY - n,
      minimumRemaining: Math.max(0, MIN_DISCOVERY - n),
      optionalSentence: written(n),
    },
    schema: nextDiscovery,
    formatName: 'pal_discovery',
    maxTokens: 1650,
    timeoutMs: 12500,
    attempts: 2,
    validate: (r) => decideNext(req, r),
    retryFeedback: () =>
      '\nUse a new decision, a distinct complete question and short, contrasting choices. Use only supported evidence.',
  });
}

export function pitch(req: PitchRequest, store: QuotaStore) {
  const { answers, minutesPerWeek, startDate, revision, resourceHint } = req;
  return makePlanResult({ answers, minutesPerWeek, startDate }, store, undefined, {
    adaptive: true,
    workshop: true,
    revision,
    resourceHint,
  });
}

export function coach(req: CoachRequest, store: QuotaStore) {
  const { resolution, action, fallback, obstacle, minutesPerWeek } = req;
  return generate({
    kind: 'adjustment',
    store,
    instructions:
      safety +
      ' Suggest one different, enjoyable next attempt addressing the obstacle. Keep the same goal. State the precise action, cue and stopping point in at most two sentences. Use existing resources, no purchases, and stay within the time budget.',
    input: { resolution, action, fallback, obstacle, minutesPerWeek },
    schema: adjustment,
    formatName: 'pal_adjustment',
    maxTokens: 310,
    timeoutMs: 12000,
    attempts: 1,
    validate: (v) => v,
  });
}
