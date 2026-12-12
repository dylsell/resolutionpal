import { z } from 'zod';
import { generate, makePlanResult, safety } from './ai';
import {
  agenda,
  alternative,
  citationsFor,
  decisions,
  missing,
  needsGoal,
  normalize,
  repeated,
} from './agenda';
import {
  adjustment,
  adjustRequest,
  goalOffer,
  nextDiscovery,
  workshopPlan,
  workshopQuestion,
} from '../workshop-schema';
import { goalLabel, validGoal } from '../goal';
import { type TurnResponse, MAX_DISCOVERY, MIN_DISCOVERY, written } from '../workshop';
import type { QuotaStore } from './store';

export type DiscoveryRequest = z.infer<typeof workshopQuestion>;
export type PitchRequest = z.infer<typeof workshopPlan>;
export type CoachRequest = z.infer<typeof adjustRequest>;

const discovery = `${safety}
You're Pal, a perceptive companion with a top hat. Your job is a measurable, satisfying, sustainable year. Choose ONE new decision from openDecisions that most changes the prescription. Respect each definition exactly. Anything settled in any answer stays settled. Never repurpose another label to ask again. A cue is timing, friction is an obstacle, recovery is a restart after that obstacle. They are NEVER three ways of choosing a favorite session. Do not ask what the first attempt should feel like, invite another way to make it repeatable, or revisit the choice of activity, reward or timing. Recommend the first move yourself in the plan. The app handles the annual target, time budget and start date.
For a vague opening or Surprise me, offer contrasting concrete experiences. If only a method like a kit is known, discover the actual object they would enjoy making. Prefer outcome early unless the user has already specified it. Avoid assuming they have supplies. Elicit an actual baseline before setting the target. After a target is chosen, stress-test it in the person's circumstances. Each decision must have a different observable consequence. Use volunteered answers to skip redundant questions. If timing, experience or motivation is known, spend that turn on a missing decision.
In learned cite other facts already supplied. Each factor needs a 1-based turn and an exact short quote from the selected answer ONLY. Never cite question text, decision notes or unchosen options. aim = concrete activity or first object, taste = enjoyment, motivation = valued payoff, scope = extent, experience = baseline, access = essential resources, context = environment affecting feasibility, friction = actual barrier, rhythm = cue, success = meaningful measure. Mark access, taste or context irrelevant when they cannot change the plan. Unresolved is null unless a missing detail materially blocks the recommendation. If any, name the obstacle. Always propose a candidate even if ready.
If they need help obtaining an essential, include a specific resource query when enough is known. Name a work when confident or provide distinguishing features. Only public terms. No personal details or location. Use nearby only for physical visits. Otherwise resource is null.
Write one short question ending in ?, 3 or 4 distinct choices on ONE axis, ideally under 50 characters each. No personal identifiers or requests for writing. Decision names what changes. Use moment for scenarios, matchup for contrasting activities, choice for decisions. Give one art symbol per matchup option, otherwise empty art. Only for a creative outcome or taste choice, optionally give an imaginative extra hatIdea. Otherwise null.
Reaction is a short conversational observation about how the most recent answer changes the plan, never generic praise or invented facts. Pick prop for the discovery.`;

const goalInstructions = `${safety}
You're Pal. Help this person choose a worthwhile, measurable commitment across the next 12 months. Ask ONE short question about the finish line, not the first session. Reaction connects the baseline and time budget to the recommendation. Propose three distinct, attainable targets, strongest fit FIRST, including a gentler path. Keep their actual activity, stated preferences and constraints. If an answer already sets a quantity, honor it in the recommended option. Vary the unresolved part, don't ask them to select the activity again. Do not include locations or personal details.
For a habit use kind weeks. activity is a short verb phrase such as "Take a scenic walk". minutes is the time each day, sessions is the number of distinct days per week, count is the number of successful weeks in the next 52. Give room to miss weeks, usually 36 to 46. Fit minutes × sessions inside weeklyMinutes including setup. If they want a daily habit offer a realistic daily option. Never turn a tiny first try into the entire year's ambition.
For cumulative results use kind total. count is the year's number, unit is a concrete, countable noun phrase such as "different mechanical builds", "novels" or "km on foot", without a quantity or time horizon. For a project series, vary the number of attainable projects (e.g. 4, 6 or 12). Keep the breadth of their interest. Only if the person may genuinely want to stop after one specific result, offer at most one kind once with finish naming that bounded achievement. Never suggest stopping after one session of a habit. Do not use vague measures like "wins" or count the act of tracking. No goal should require a perfect streak.`;

export function offerGoal(req: DiscoveryRequest, offer: z.infer<typeof goalOffer>): TurnResponse {
  const { reaction, question, targets } = offer;
  const options = targets.map(goalLabel);
  if (
    !question.endsWith('?') ||
    targets.filter((g) => g.kind === 'once').length > 1 ||
    targets.some((g) => !validGoal(g, req.minutesPerWeek ?? 0)) ||
    new Set(options.map(normalize)).size !== options.length ||
    req.answers.some((a) => normalize(a.question) === normalize(question))
  ) {
    throw new Error('Invalid target choices');
  }
  return {
    ready: false,
    question: {
      question,
      options,
      targets,
      facts: citationsFor(req),
      reaction,
      prop: 'target',
      style: 'choice',
      dimension: 'horizon',
      decision: 'Choose a measurable commitment that fits the weekly budget.',
    },
  };
}

export function decideNext(req: DiscoveryRequest, result: z.infer<typeof nextDiscovery>): TurnResponse {
  const n = req.answers.length;
  const { reaction, resource, question, options, decision, dimension, style, prop } = result;
  const ready = { ready: true as const, reaction, resource };
  if (n >= MAX_DISCOVERY) return ready;
  const available = agenda(req);
  const open = missing(req, result, available);
  const facts = citationsFor(req, result.learned);
  if (n >= MIN_DISCOVERY && req.goal && !open.length) return ready;
  if (
    !question.endsWith('?') ||
    options.some((o) => !normalize(o)) ||
    new Set(options.map(normalize)).size !== options.length
  )
    throw new Error('Incomplete question');
  if (!open.some((d) => d === dimension) || repeated(req, question, options)) {
    const fallback = alternative(req, open);
    if (fallback) return { ready: false, question: { ...fallback, facts } };
    // If information came from a rich written answer there can be fewer
    // open essentials than the minimum interview length.
    if (n < MIN_DISCOVERY && !open.length) {
      const updated = { ...req, facts };
      const extra = alternative(req, agenda(updated));
      if (extra) return { ready: false, question: { ...extra, facts } };
    }
    throw new Error('Repeated dimension');
  }
  const hatIdea =
    (dimension === 'outcome' || dimension === 'enjoyment') &&
    result.hatIdea &&
    !options.some((o) => normalize(o) === normalize(result.hatIdea!)) &&
    !repeated(req, question, [result.hatIdea])
      ? result.hatIdea
      : undefined;
  return {
    ready: false,
    question: {
      question,
      options: hatIdea ? [...options, hatIdea] : options,
      decision,
      dimension,
      facts,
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
  const input = { answers: req.answers, weeklyMinutes: req.minutesPerWeek };
  const common = { kind: 'followups' as const, store, timeoutMs: 12500, attempts: 2 };
  if (needsGoal(req)) {
    return generate({
      ...common,
      instructions: goalInstructions,
      input,
      schema: goalOffer,
      formatName: 'pal_targets',
      maxTokens: 750,
      validate: (r) => offerGoal(req, r),
      retryFeedback: () =>
        '\nUse 3 different targets. Check every weekly product against the time limit. At most one single finish.',
    });
  }
  const available = agenda(req);
  const due = available.filter((d) => ['experience', 'cue', 'friction', 'recovery'].includes(d));
  const allowed = n >= 8 && due.length ? due : available;
  // On the last turn the model only needs to gather any outstanding resource.
  const schema = allowed.length ? nextDiscovery.extend({ dimension: z.enum(allowed) }) : nextDiscovery;
  return generate({
    ...common,
    instructions: discovery,
    input: {
      ...input,
      goal: req.goal,
      openDecisions: Object.fromEntries(allowed.map((d) => [d, decisions[d]])),
      remaining: MAX_DISCOVERY - n,
      minimumRemaining: Math.max(0, MIN_DISCOVERY - n),
      optionalSentence: written(n),
    },
    schema,
    formatName: 'pal_discovery',
    maxTokens: 1650,
    validate: (r) => decideNext(req, r),
    retryFeedback: () =>
      '\nUse a genuinely new, open decision. Ask a distinct question with complete contrasting choices. Do not offer any answer they have already chosen.',
  });
}

export function pitch(req: PitchRequest, store: QuotaStore) {
  const { answers, minutesPerWeek, startDate, revision, resourceHint } = req;
  return makePlanResult({ answers, minutesPerWeek, startDate }, store, undefined, {
    adaptive: true,
    workshop: true,
    revision,
    goal: req.goal,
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
