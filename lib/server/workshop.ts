import { z } from 'zod';
import { generate, makePlanResult, safety } from './ai';
import {
  agenda,
  alternative,
  citationsFor,
  decisions,
  missing,
  needsGoal,
  needsVision,
  concrete,
  responseFor,
  normalize,
  repeated,
} from './agenda';
import {
  adjustment,
  adjustRequest,
  goalOffer,
  visionOffer,
  goalSchema,
  estimatedTotal,
  targetOptions,
  newGoalOffer,
  nextDiscovery,
  workshopPlan,
  workshopQuestion,
} from '../workshop-schema';
import { goalLabel, validGoal, type Goal } from '../goal';
import { type TurnResponse, MAX_DISCOVERY, MIN_DISCOVERY, written } from '../workshop';
import type { QuotaStore } from './store';

export type DiscoveryRequest = z.infer<typeof workshopQuestion>;
export type PitchRequest = z.infer<typeof workshopPlan>;
export type CoachRequest = z.infer<typeof adjustRequest>;

const speak =
  'Write reaction as ONE complete, playful sentence under 80 characters ending with punctuation. Speak to them directly. No internal planning commentary, summaries or dangling phrases.';
const imagine = `${safety}
${speak}
Turn their specific interest into three appealing, genuinely different pictures of a year well spent. Each title is a stand-alone possibility they can picture, in plain language, under 65 characters. Ask one short question about the year they want. No numbers, quotas, timing, supplies or schedules yet. Lead with the best fit.
For someone excited by making things, collecting experiences or finishing works, lead with a series of different named outcomes tied together by their taste. A first robot can lead to a collection of moving inventions. Don't assume every project must be another robot. For an experience they want regularly, offer practice with a meaningful benefit or setting. For developing a capability or an accumulated result, use milestone. Only use single if the person explicitly wants to stop after one bounded result. Respect any ambition already stated. Differentiate the destinations, not just the difficulty.
Each vision declares the ONE prerequisite worth checking before committing. Use resources when materials, money or access matter, setting if local conditions would affect feasibility, otherwise none. Respect confirmed access.`;

export function offerVision(req: DiscoveryRequest, offer: z.infer<typeof visionOffer>): TurnResponse {
  const { visions, question } = offer;
  const options = visions.map((v) => v.title);
  if (
    !question.endsWith('?') ||
    new Set(options.map(normalize)).size !== options.length ||
    options.some((o) => !concrete(o)) ||
    req.answers.some((a) => normalize(a.question) === normalize(question))
  ) {
    throw new Error('Incomplete question');
  }
  return {
    ready: false,
    question: {
      dimension: 'vision',
      decision: 'Choose the kind of year to aim for.',
      style: 'choice',
      prop: 'star',
      question,
      options,
      visions,
      facts: citationsFor(req),
      reaction: responseFor('vision', offer.reaction),
    },
  };
}

function targetFormat(req: DiscoveryRequest) {
  // Constrain the model to the measurement the user just chose.
  const kind = req.vision?.kind;
  const item =
    kind === 'series' || kind === 'milestone'
      ? estimatedTotal
      : kind === 'practice'
        ? goalSchema.options[0]
        : kind === 'single'
          ? goalSchema.options[2]
          : targetOptions;
  return newGoalOffer.extend({ targets: z.array(item).length(3) });
}

function costed(req: DiscoveryRequest, goal: Goal): Goal {
  if (goal.kind !== 'total') return goal;
  // Walking distance needs an explicit conversion even if the model
  // underestimates the cost. Budget at a sustainable 5 km/h or slower.
  const context = normalize([req.vision?.title, goal.unit, ...req.answers.map((a) => a.answer)].join(' '));
  const unit = normalize(goal.unit);
  const onFoot = /\b(walk|walking|walks|on foot|hiking|hike|hikes|stroll|strolling)\b/.test(context);
  const floor = !onFoot
    ? 0
    : /\b(km|kms|kilomet(?:er|re)s?)\b/.test(unit)
      ? 12
      : /\b(mi|miles?)\b/.test(unit)
        ? 20
        : /\b(met(?:er|re)s?)\b/.test(unit)
          ? 0.012
          : 0;
  return floor ? { ...goal, minutesPerUnit: Math.max(goal.minutesPerUnit ?? 0, floor) } : goal;
}

const discovery = `${safety}
You're Pal, a perceptive companion with a top hat. Your job is a measurable, satisfying, sustainable year. Choose ONE new decision from openDecisions that most changes the prescription. Respect each definition exactly. Anything settled in any answer stays settled. Never repurpose another label to ask again. A cue is timing, friction is an obstacle, recovery is a restart after that obstacle. They are NEVER three ways of choosing a favorite session. Do not ask what the first attempt should feel like, invite another way to make it repeatable, or revisit the choice of activity, reward or timing. Recommend the first move yourself in the plan. The app handles the annual target, time budget and start date.
For a vague opening or Surprise me, offer contrasting concrete experiences. If only a method like a kit is known, discover the actual object they would enjoy making. Prefer outcome early unless the user has already specified it. Avoid assuming they have supplies. Elicit an actual baseline before setting the target. After a target is chosen, stress-test it in the person's circumstances. Each decision must have a different observable consequence. Use volunteered answers to skip redundant questions. If timing, experience or motivation is known, spend that turn on a missing decision. If the topic spans very different interests, give wide-ranging, vivid starting points. For a written goal that names the subject, never replace it. For friction, ONLY name obstacles, no solutions. If a method is genuinely unresolved, ask for the missing constraint that would change the choice of resource, for example an affordable price range for a specific kit. Never ask a generic 'what else do you need' question.
In learned cite other facts already supplied. Each factor needs a 1-based turn and an exact short quote from the selected answer ONLY. Never cite question text, decision notes or unchosen options. aim = concrete activity or first object, taste = enjoyment, motivation = valued payoff, scope = extent, experience = baseline, access = essential resources, context = environment affecting feasibility, friction = actual barrier, rhythm = cue, success = meaningful measure. Mark access, taste or context irrelevant when they cannot change the plan. Unresolved is null unless a missing detail materially blocks the recommendation. If any, name the obstacle. Always propose a candidate even if ready.
If they need help obtaining an essential, include a specific resource query when enough is known. Name a work when confident or provide distinguishing features. Only public terms. No personal details or location. Use nearby only for physical visits. Otherwise resource is null.
Write one short question ending in ?, 3 or 4 distinct choices on ONE axis, ideally under 50 characters each. No personal identifiers or requests for writing. Decision names what changes. Use moment for scenarios, matchup for contrasting activities, choice for decisions. Give one art symbol per matchup option, otherwise empty art. Only for a creative outcome or taste choice, optionally give an imaginative extra hatIdea. Otherwise null.
${speak}
The selected topic alone is NEVER evidence. Make something, a kit or a small model is still abstract. For outcome, every choice must be a specific activity or finished object, for example a line-following robot, a mechanical bird or a marble maze. For enjoyment, learn the distinctive attraction without offering the same choice again. If they already told you an activity, use it. Only cite an aim that identifies a concrete action or object. For resources learn what is owned or how to obtain what matters, including a budget when useful. For setting learn what is available for normal attempts. Reserve the backup decision for recovery. React to the stated obstacle with a targeted workaround. Stick to the selected year and ask only what the open decision specifies. Pick prop for the discovery.`;

const goalInstructions = `${safety}
You're Pal. Help this person choose a worthwhile, measurable commitment across the next 12 months. Ask ONE short question about the finish line, not the first session. Reaction connects the baseline and time budget to the recommendation. Propose three distinct, attainable targets, strongest fit FIRST, including a gentler path. Keep their actual activity, stated preferences and constraints. If an answer already sets a quantity, honor it in the recommended option. Vary the unresolved part, don't ask them to select the activity again. Do not include locations or personal details.
For a habit use kind weeks. activity is a short verb phrase such as "Take a scenic walk". minutes is the time each day, sessions is the number of distinct days per week, count is the number of successful weeks in the next 52. Give room to miss weeks, usually 36 to 46. Fit minutes × sessions inside weeklyMinutes including setup. If they want a daily habit offer a realistic daily option. Never turn a tiny first try into the entire year's ambition.
For cumulative results use kind total. count is the year's number, unit is a concrete, countable noun phrase such as "different mechanical builds", "novels" or "km on foot", without a quantity or time horizon. For a project series, vary the number of attainable projects (e.g. 4, 6 or 12). Keep the breadth of their interest. For a chosen single finish, use kind once with finish naming that bounded achievement. Never suggest stopping after one session of a habit. Do not use vague measures like "wins" or count the act of tracking. No goal should require a perfect streak.
${speak}
Respect the chosen vision exactly. This is a choice of AMOUNT, so ask a short pace or quantity question. For practice, propose distinct rhythms that let them enjoy that specific experience. For series, lead with a realistic collection of finished projects. Use 2 to 12 distinct finished works, ideally a workable cadence like one every two months. For milestone, count concrete units toward the chosen result. Use specific, easy-to-read units. Use minutesPerUnit as a conservative estimate of active minutes per completed unit, including setup, at THEIR experience level. count × minutesPerUnit must fit weeklyMinutes × 44. For walking allow at least 12 min/km or 20 min/mile. Shrink the size of each project if necessary. For a single finish, vary the scope of the deliverable. No generic "make something", "practice", "do more" or "sessions". Keep activity, unit and finish under 40 characters.`;

export function offerGoal(req: DiscoveryRequest, offer: z.infer<typeof goalOffer>): TurnResponse {
  const { reaction } = offer;
  const estimates = offer.targets.map((g) => costed(req, g));
  // One overambitious alternative shouldn't spoil two usable choices.
  const targets = req.vision ? estimates.filter((g) => validGoal(g, req.minutesPerWeek ?? 0)) : estimates;
  const question =
    req.vision?.kind === 'series'
      ? 'How many would you love to finish this year?'
      : req.vision?.kind === 'practice'
        ? 'Which rhythm would you look forward to keeping?'
        : req.vision?.kind === 'single'
          ? 'Which finish feels right for you?'
          : req.vision
            ? 'Which target feels like a stretch you can reach?'
            : offer.question;
  const options = targets.map(goalLabel);
  if (
    targets.length < 2 ||
    !question.endsWith('?') ||
    (req.vision &&
      targets.some(
        (g) =>
          g.kind !==
          (req.vision?.kind === 'practice' ? 'weeks' : req.vision?.kind === 'single' ? 'once' : 'total'),
      )) ||
    (req.vision?.kind !== 'single' && targets.filter((g) => g.kind === 'once').length > 1) ||
    targets.some((g) =>
      g.kind === 'weeks'
        ? !concrete(g.activity)
        : g.kind === 'total'
          ? (!!req.vision && !g.minutesPerUnit) ||
            (req.vision?.kind === 'series' && (g.count < 2 || g.count > 12)) ||
            /(?:^| )(weeks?|days?|hours?|minutes?|sessions?|attempts?|times?|things?|wins?)$/.test(
              normalize(g.unit),
            )
          : !concrete(g.finish),
    ) ||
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
      reaction: responseFor('horizon', reaction),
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
  const ready = { ready: true as const, reaction: responseFor('horizon', reaction), resource };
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
  if (open.includes('outcome') && dimension === 'outcome' && options.some((o) => !concrete(o)))
    throw new Error('Unresolved target');
  if (!open.some((d) => d === dimension) || repeated(req, question, options)) {
    const fallback = alternative(req, open);
    if (fallback) return { ready: false, question: { ...fallback, facts } };
    // If information came from a rich written answer there can be fewer
    // open essentials than the minimum interview length.
    if (n < MIN_DISCOVERY && !open.length) {
      const updated = { ...req, facts };
      // A written sentence can cover several decisions at once. When
      // the next call will be a structured offer, ask a fresh preference
      // instead of pretending we still need a subject or baseline.
      const extra = alternative(
        req,
        needsVision(updated) ? ['variety'] : needsGoal(updated) ? ['checkpoint'] : agenda(updated),
      );
      if (extra) return { ready: false, question: { ...extra, facts } };
    }
    throw new Error('Repeated dimension');
  }
  const hatIdea =
    (dimension === 'outcome' || dimension === 'enjoyment') &&
    result.hatIdea &&
    concrete(result.hatIdea) &&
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
      reaction: responseFor(dimension, reaction),
      style: style === 'matchup' && result.art.length !== options.length ? 'choice' : style,
      prop,
      art: result.art,
      hatIdea,
    },
  };
}

export async function discover(req: DiscoveryRequest, store: QuotaStore): Promise<TurnResponse> {
  const n = req.answers.length;
  const input = { answers: req.answers, weeklyMinutes: req.minutesPerWeek, vision: req.vision };
  const common = { kind: 'followups' as const, store, timeoutMs: 12500, attempts: 2 };
  if (needsVision(req)) {
    return generate({
      ...common,
      instructions: imagine,
      input,
      schema: visionOffer,
      formatName: 'pal_vision',
      maxTokens: 800,
      validate: (r) => offerVision(req, r),
      retryFeedback: () => '\nGive three different concrete destinations, each in one short phrase.',
    });
  }
  if (needsGoal(req)) {
    return generate({
      ...common,
      instructions: goalInstructions,
      input,
      schema: targetFormat(req),
      formatName: 'pal_targets',
      maxTokens: 750,
      validate: (r) => offerGoal(req, r),
      retryFeedback: () =>
        '\nUse 3 different attainable targets for their actual interest. Reduce quantity or project size. Check every weekly product and every annual effort estimate, with at least 12 minutes per walking km.',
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
    retryFeedback: (category) =>
      category === 'interview_target'
        ? '\nGive specific activities or objects, not broad categories, supplies or methods.'
        : '\nUse a genuinely new, open decision. Ask a distinct question with complete contrasting choices. Do not offer any answer they have already chosen.',
  });
}

export function pitch(req: PitchRequest, store: QuotaStore) {
  const { answers, minutesPerWeek, startDate, revision, resourceHint } = req;
  return makePlanResult({ answers, minutesPerWeek, startDate }, store, undefined, {
    adaptive: true,
    workshop: true,
    revision,
    goal: req.goal,
    vision: req.vision,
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
