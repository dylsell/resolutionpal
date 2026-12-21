import { focusGap } from '../focus';
import type { z } from 'zod';
import { type QuestionDimension as Dimension } from '../quiz';
import { topics, MAX_DISCOVERY, MIN_DISCOVERY, type Turn } from '../workshop';
import { type Citation, type factors, type nextDiscovery, type workshopQuestion } from '../workshop-schema';

type Request = z.infer<typeof workshopQuestion>;
type Assessment = z.infer<typeof nextDiscovery>;
type Factor = (typeof factors)[number];

// Each decision gets one slot. A free-form "decision" string is never the key.
export const decisions = {
  outcome:
    'Pick among vivid concrete activities, named projects or subjects. Every option should resolve the choice in a single tap.',
  enjoyment: 'One distinguishing taste or interest that will change the recommendation.',
  personal_value: 'The payoff in their life. Never ask for another variant of the activity.',
  experience: 'Recent baseline. Use observable quantities (including zero) or actual skill, not aspirations.',
  resources: 'Essential access they have or must secure. Skip for a self-contained practice.',
  setting: 'An environmental constraint that changes feasibility. Only if it matters.',
  cue: 'A reliable opportunity to act. If timing is known, skip it.',
  friction: 'What actually stopped them last time or is most likely to interfere.',
  recovery: 'A specific restart or alternative that directly solves the stated obstacle. No catch-up.',
  support:
    'What kind of encouragement would they like when they reach a milestone? Include a private option.',
  progress:
    'What evidence of progress would they enjoy keeping? Do not renegotiate pace or the counting rule.',
  adaptation: 'A concrete test for when to scale back, progress or switch tactics over the year.',
  variety:
    'How much novelty or specialization would keep the year interesting? Do not change the annual target.',
  checkpoint: 'An early sign the activity is paying off in real life, separate from the annual quota.',
  method: 'A consequential technique, material or budget constraint still blocking a real attempt.',
} as const;
type Key = keyof typeof decisions;
const mapped: Partial<Record<Dimension, Factor>> = {
  outcome: 'aim',
  enjoyment: 'taste',
  personal_value: 'motivation',
  experience: 'experience',
  resources: 'access',
  setting: 'context',
  cue: 'rhythm',
  friction: 'friction',
};
export const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// Evidence belongs to the prompt it preceded. Editing an answer discards
// downstream prompts, so facts from the old branch cannot survive the edit.
/** A topic or way to get started can't stand in for something to do. */
const generic = new Set(
  [
    ...topics,
    'something useful',
    'a project',
    'something creative',
    'a small model',
    'a model',
    'making things',
    'a beginner project',
    'a small project',
    'something simple',
    'a craft',
    'a hobby',
    'something fun',
    'something',
    'another project',
    'a class',
    'make things',
    'a template',
    'a starter kit',
  ].map(normalize),
);
export function concrete(answer: string) {
  const value = normalize(answer);
  return (
    !!value &&
    !generic.has(value) &&
    !/^(?:(?:i|d|like|want|to|do|start|use|using|a|an|the|with|buy|get|try|make|build|beginner|starter|easy|simple|small|tiny|new|some|from|something|things|kit|template) )*(kit|kits|supplies|class|model|project|something|template|tutorial|app|thing|things)$/.test(
      value,
    )
  );
}

function supported(req: Request, f: Citation) {
  const t = req.answers[f.turn - 1];
  const phrase = normalize(f.quote);
  if (!t || !phrase || !(' ' + normalize(t.answer) + ' ').includes(' ' + phrase + ' ')) return false;
  // Selecting a category cannot establish a preference, baseline or access.
  if (f.turn === 1 && !('source' in t)) return false;
  if (f.factor === 'aim')
    return (t.dimension === 'outcome' || 'source' in t) && concrete(t.answer) && concrete(phrase);
  if (f.factor === 'taste' || f.factor === 'motivation') {
    return ['personal_value', 'enjoyment'].includes(t.dimension ?? '') || 'source' in t;
  }
  // In a new interview only a free-form answer or the matching
  // decision can establish a baseline, constraint, cue or obstacle.
  if (
    req.ambitionFirst &&
    !('source' in t) &&
    ['experience', 'access', 'context', 'friction', 'rhythm'].includes(f.factor)
  )
    return !!t.dimension && mapped[t.dimension] === f.factor;
  // Proposed numbers and prompts are not evidence of past experience.
  return t.dimension !== 'horizon' && t.dimension !== 'vision';
}

export function citationsFor(req: Request, learned: Citation[] = []) {
  const facts = new Map<Factor, Citation>();
  for (const f of [...(req.facts ?? []), ...learned]) if (supported(req, f)) facts.set(f.factor, f);
  return [...facts.values()];
}
function asked(req: Request, dimension: Dimension) {
  return (
    req.answers.some((t) => t.dimension === dimension && (dimension !== 'outcome' || concrete(t.answer))) ||
    citationsFor(req).some((f) => f.factor === mapped[dimension])
  );
}

function hasSubject(req: Request) {
  if (!req.guided) return asked(req, 'outcome');
  const index = req.answers.findIndex((a) => a.dimension === 'vision');
  return !!req.focus && !focusGap(req.focus, index < 0 ? req.answers : req.answers.slice(0, index));
}
function hasInterest(req: Request) {
  return !!req.focus?.reason || asked(req, 'enjoyment') || asked(req, 'personal_value');
}

export function needsVision(req: Request) {
  return (
    !!req.ambitionFirst &&
    !req.vision &&
    !req.goal &&
    req.answers.length < MAX_DISCOVERY - 1 &&
    hasSubject(req) &&
    hasInterest(req)
  );
}

function prerequisite(req: Request) {
  const dimension = req.vision?.prerequisite;
  if (dimension && dimension !== 'none' && !asked(req, dimension)) return dimension;
}

export function needsGoal(req: Request) {
  const n = req.answers.length;
  if (req.guided && (!req.vision || !hasSubject(req))) return false;
  if (req.goal || !req.minutesPerWeek || n >= MAX_DISCOVERY) return false;
  // Keep the last decision for the target in a long or migrated draft.
  if (n === MAX_DISCOVERY - 1) return true;
  if (req.ambitionFirst && !req.vision) return false;
  if (!hasSubject(req) || !hasInterest(req)) return false;
  return (
    !prerequisite(req) &&
    (asked(req, 'experience') || (!req.ambitionFirst && req.answers.some((t) => t.dimension === 'horizon')))
  );
}

const followThrough: Key[] = ['cue', 'friction', 'recovery'];
export function agenda(req: Request): Key[] {
  const n = req.answers.length;
  if (n >= MAX_DISCOVERY) return [];
  if (!req.goal) {
    // Discover and imagine first. Only a written opening can already name
    // both a concrete activity and the reason for choosing it.
    if (!hasSubject(req)) {
      const typed = n === 1 && 'source' in req.answers[0];
      return typed ? ['outcome', 'enjoyment', 'personal_value'] : ['outcome'];
    }
    if (!hasInterest(req)) return ['enjoyment', 'personal_value'];
    if (needsVision(req)) return [];
    if (!asked(req, 'experience')) return ['experience'];
    const need = prerequisite(req);
    if (need) return [need];
    return [];
  }
  const available = (Object.keys(decisions) as Key[]).filter((d) => {
    if ((req.focus?.reason && d === 'personal_value') || d === 'outcome' || asked(req, d)) return false;
    if (d === 'recovery') return asked(req, 'friction');
    if (d === 'method') return asked(req, 'resources') || (!!req.vision && n < MIN_DISCOVERY);
    if (d === 'variety' || d === 'checkpoint') return !!req.vision && n < MIN_DISCOVERY;
    if (req.vision) {
      if (d === 'resources' || d === 'setting' || d === 'experience' || d === 'enjoyment') return false;
      if (d === 'progress' && req.goal?.kind === 'weeks' && n >= MIN_DISCOVERY) return false;
    }
    return true;
  });
  if (req.vision) {
    const essentials = available.filter((d) => followThrough.includes(d));
    if (essentials.length) return essentials;
    // Give a short path a useful decision about how to sustain the year.
    if (n < MIN_DISCOVERY && available.includes('adaptation')) return ['adaptation'];
  }
  return available;
}

export function missing(req: Request, r: Assessment, open: Key[]) {
  const known = new Set<Factor>(citationsFor(req, r.learned).map((f) => f.factor));
  // A long opening can use ten turns before the user picks a target. The
  // chosen vision still requires a baseline and any explicit prerequisite.
  // A quoted answer may satisfy these, a model's "irrelevant" flag cannot.
  if (req.vision && !req.goal) {
    return open.filter((d) => {
      const factor = mapped[d];
      return !factor || !known.has(factor);
    });
  }
  r.irrelevant.forEach((f) => known.add(f));
  const gaps = open.filter((d) => {
    const factor = mapped[d];
    if (factor && known.has(factor)) return false;
    if (req.answers.length < MIN_DISCOVERY) return true;
    if (req.vision)
      return followThrough.includes(d) || (d === 'method' && r.dimension === d && !!r.unresolved);
    return !!factor || d === 'recovery' || (d === 'method' && r.dimension === d && !!r.unresolved);
  });
  const due = gaps.filter((d) => d === 'experience' || followThrough.includes(d));
  return req.answers.length >= 8 && due.length ? due : gaps;
}

// Detect re-labelled reruns even when the model changes the opening words.
// Compare choices, not just prompts. Shared activity names alone are fine.
function terms(s: string) {
  const skip =
    /^(a|an|i|it|is|at|the|of|with|for|and|to|in|on|my|by|you|your|me|that|this|which|how|what|would|could|will|do|does|be|most|feel|feels|make|makes|like|want|first|more|best|one|try|keep|about|just)$/;
  return new Set(
    normalize(s)
      .split(' ')
      .filter((w) => !skip.test(w) && w),
  );
}
function similar(a: string, b: string) {
  if (normalize(a) === normalize(b)) return true;
  const x = terms(a),
    y = terms(b);
  const common = [...x].filter((w) => y.has(w)).length;
  return (
    (common >= 2 && common / Math.max(x.size, y.size) >= 0.74) ||
    (common >= 3 && common / Math.min(x.size, y.size) >= 0.75)
  );
}
export function repeated(req: Request, question: string, options: string[]) {
  if (
    req.goal &&
    /\b(worth repeating|most repeatable|easiest to repeat|first .{0,34}feel like)\b/.test(normalize(question))
  )
    return true;
  return req.answers.some((t) => similar(question, t.question) || options.some((o) => similar(o, t.answer)));
}

// A model that proposes a settled decision should never strand the user on
// "try again". Prefer an actionable open question with no new assumptions.
const backup: Partial<Record<Key, [string, string[]]>> = {
  enjoyment: [
    'What part would you most look forward to?',
    [
      'Discovering something new',
      'Making something I can share',
      'Seeing my skill grow',
      'Losing track of time',
    ],
  ],
  experience: [
    'Over the last four weeks, how often did you do this?',
    ['I haven’t started yet', 'Once or twice in total', 'About once a week', 'Several times a week'],
  ],
  friction: [
    'Looking back, what’s most likely to knock a week off course?',
    ['Plans change at short notice', 'I run out of energy', 'I get bored', 'I hit a snag and stop'],
  ],
  recovery: [
    'You’ve missed a week. What’s your way back in?',
    [
      'A two-minute restart at my usual cue',
      'Move one session to my next free day',
      'Ask someone to join my next attempt',
    ],
  ],
  cue: [
    'Which part of your week gives you the most reliable opening?',
    ['After my first meal', 'When work or school ends', 'Before I wind down', 'A weekend morning'],
  ],
  adaptation: [
    'After a month, what would tell you to change course?',
    ['Two weeks below my target', 'It feels easy for three weeks', 'I’m starting to dread it'],
  ],
  resources: [
    'What’s still missing before you can start?',
    ['I have what I need', 'I need a free or borrowed option', 'I need help finding the right supplies'],
  ],
  setting: [
    'What might limit where you can do this?',
    ['Travel time', 'Weather or daylight', 'Limited space', 'No limits that matter'],
  ],
  personal_value: [
    'What do you want to feel different a year from now?',
    [
      'I trust myself to follow through',
      'I have more energy',
      'I’ve learned something I’m proud of',
      'I feel more connected',
    ],
  ],
  progress: [
    'What would you enjoy looking back on in December?',
    ['A photo collection', 'A few short notes', 'Just my total here'],
  ],
  support: [
    'How would you like to celebrate a milestone?',
    ['Quietly mark it for myself', 'Tell a friend', 'Show someone what I learned'],
  ],
  variety: [
    'How would you like this to evolve over the year?',
    ['Go deeper into one specialty', 'Explore several related ideas', 'Build toward a personal challenge'],
  ],
  checkpoint: [
    'Which change would you most like to notice in the first month?',
    ['Starting takes less effort', 'I can do something new', 'I look forward to the next time'],
  ],
  method: [
    'What would help you through an unfamiliar step?',
    ['A worked example', 'A short video', 'Room to experiment first'],
  ],
};
export function alternative(req: Request, open: Key[]): Turn | undefined {
  for (const dimension of open) {
    const pair = backup[dimension];
    if (!pair || repeated(req, ...pair)) continue;
    const [question, options] = pair;
    return {
      dimension,
      decision: decisions[dimension],
      question,
      options,
      prop: 'target',
      style: 'choice',
      reaction: responseFor(dimension),
    };
  }
}

const replies: Partial<Record<Dimension, string>> = {
  role: 'A job title or a few everyday tasks will do.',
  skill: 'Let’s give that new skill a name.',
  application: 'Let’s picture the first time you’ll use it.',
  outcome: 'Let’s try a few ideas on for size.',
  enjoyment: 'I want to know which part you’d look forward to.',
  personal_value: 'Let’s give this a reason to stick.',
  vision: 'Fast-forward a year. Which version makes you smile?',
  experience: 'Let’s see where you’re starting from.',
  setting: 'Let’s work with what’s around you.',
  resources: 'I can help you find what’s missing.',
  horizon: 'I’ve left room for the occasional messy week.',
  cue: 'Let’s find a moment you already have.',
  friction: 'What tends to trip you up on a busy week?',
  recovery: 'Let’s make a way back in, even on a tough day.',
  adaptation: 'You can change the pace along the way.',
  progress: 'Let’s give you something to look back on.',
  variety: 'Let’s leave room for a few surprises.',
  checkpoint: 'The first month can tell us a lot.',
  support: 'I’m always up for celebrating.',
  method: 'Let’s get the details right.',
};
export function responseFor(dimension: Dimension, reaction?: string) {
  const sentence = reaction?.trim().match(/^.{1,108}?[.!?](?=\s|$)/u)?.[0];
  if (sentence && !/\b(?:and|the|is|to|your|with|a|an|of|at|by|for|that|or)[.!?]$/i.test(sentence))
    return sentence;
  return replies[dimension] ?? 'I’m putting your choices together.';
}
