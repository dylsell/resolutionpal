import type { z } from 'zod';
import { type QuestionDimension as Dimension } from '../quiz';
import { MAX_DISCOVERY, MIN_DISCOVERY, type Turn } from '../workshop';
import { type Citation, type factors, type nextDiscovery, type workshopQuestion } from '../workshop-schema';

type Request = z.infer<typeof workshopQuestion>;
type Assessment = z.infer<typeof nextDiscovery>;
type Factor = (typeof factors)[number];

// Each decision gets one slot. A free-form "decision" string is never the key.
export const decisions = {
  outcome: 'The actual activity, subject or object. A method like a kit is insufficient.',
  enjoyment: 'One distinguishing taste or interest that will change the recommendation.',
  personal_value: 'The payoff in their life. Never ask for another variant of the activity.',
  experience: 'Recent baseline. Use observable quantities (including zero) or actual skill, not aspirations.',
  resources: 'Essential access they have or must secure. Skip for a self-contained practice.',
  setting: 'An environmental constraint that changes feasibility. Only if it matters.',
  cue: 'A reliable opportunity to act. If timing is known, skip it.',
  friction: 'What actually stopped them last time or is most likely to interfere.',
  recovery: 'A specific restart after the known obstacle or a missed week. No catch-up.',
  progress: 'One clear rule for what counts toward the chosen target. Do not renegotiate pace.',
  adaptation: 'A concrete test for when to scale back, progress or switch tactics over the year.',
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
export function citationsFor(req: Request, learned: Citation[] = []) {
  const facts = new Map<Factor, Citation>();
  for (const f of [...(req.facts ?? []), ...learned]) {
    const source = req.answers[f.turn - 1]?.answer;
    const phrase = normalize(f.quote);
    if (source && phrase && (' ' + normalize(source) + ' ').includes(' ' + phrase + ' '))
      facts.set(f.factor, f);
  }
  return [...facts.values()];
}

function asked(req: Request, dimension: Dimension) {
  return (
    req.answers.some((t) => t.dimension === dimension) ||
    citationsFor(req).some((f) => f.factor === mapped[dimension])
  );
}

export function needsGoal(req: Request) {
  const n = req.answers.length;
  if (req.goal || !req.minutesPerWeek || n < 3 || n >= MAX_DISCOVERY) return false;
  // Old saved interviews can have a vague "horizon" but no quantified choice.
  return n >= 5 || (asked(req, 'experience') && (asked(req, 'outcome') || n >= 4));
}

export function agenda(req: Request): Key[] {
  const n = req.answers.length;
  const keys = Object.keys(decisions) as Key[];
  if (n >= MAX_DISCOVERY) return [];
  const available = keys.filter((d) => {
    // One refinement for a broad choice like "something useful". Never reopen
    // the activity after the annual commitment, or on the same turn twice.
    if (d === 'outcome')
      return (
        !req.goal &&
        !citationsFor(req).some((f) => f.factor === 'aim') &&
        req.answers.filter((a) => a.dimension === d).length < 2
      );
    if (asked(req, d)) return false;
    if (d === 'recovery') return asked(req, 'friction');
    if (d === 'adaptation' || d === 'progress') return !!req.goal;
    if (d === 'method') return !!req.goal && (asked(req, 'resources') || asked(req, 'setting'));
    return true;
  });
  if (!req.goal) {
    if (n === 3 && !asked(req, 'outcome'))
      return available.filter((d) => d === 'outcome' || d === 'experience');
    if (n >= 3 && !asked(req, 'experience')) return ['experience'];
    return available.filter((d) =>
      ['outcome', 'enjoyment', 'experience', 'personal_value', 'resources', 'setting'].includes(d),
    );
  }
  return available;
}

// Direct answers stay settled even when a later model turn forgets to cite
// them. Volunteered information also counts, with an exact answer as evidence.
export function evidence(req: Request, r: Assessment) {
  const known = new Set<Factor>();
  for (const a of req.answers) {
    const factor = a.dimension && mapped[a.dimension];
    if (factor) known.add(factor);
  }
  if (req.goal) {
    known.add('scope');
    known.add('success');
  }
  for (const f of citationsFor(req, r.learned)) known.add(f.factor);
  r.irrelevant.forEach((f) => known.add(f));
  return known;
}

export function missing(req: Request, r: Assessment, open: Key[]) {
  const known = evidence(req, r);
  const gaps = open.filter((d) => {
    if (d === 'outcome' && asked(req, d)) {
      return !!r.unresolved && !citationsFor(req, r.learned).some((f) => f.factor === 'aim');
    }
    const factor = mapped[d];
    if (factor && known.has(factor)) return false;
    if (req.answers.length < MIN_DISCOVERY) return true;
    // Extra turns need a specific gap, never a request for another flavor
    // of the first session. An optional method is useful only if pivotal.
    return !!factor || d === 'recovery' || (d === 'method' && r.dimension === d && !!r.unresolved);
  });
  const due = gaps.filter((d) => ['experience', 'cue', 'friction', 'recovery'].includes(d));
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
    'How will you know a session counts?',
    ['I’ve put in the planned time', 'I’ve reached a clear stopping point', 'I can show what I did'],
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
      reaction: req.goal
        ? 'Let’s see how this holds up in a real week.'
        : 'Let’s find a pace that fits where you are today.',
    };
  }
}
