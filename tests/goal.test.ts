import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { agenda, needsGoal, repeated } from '../lib/server/agenda';
import { decideNext, offerGoal, type DiscoveryRequest } from '../lib/server/workshop';
import { goalOffer, type nextDiscovery, workshopQuestion, workshopPlan } from '../lib/workshop-schema';
import {
  adjustGoal,
  checkpointGoal,
  goalLabel,
  goalProgress,
  keepHistory,
  setTally,
  validGoal,
  validTallies,
  type Goal,
} from '../lib/goal';
import { changeAnswer, chosenGoal, requestPlan, validWorkshop, type Workshop } from '../lib/workshop';
import type { QuizAnswer } from '../lib/schemas';

const walk = {
  kind: 'weeks',
  activity: 'Walk a scenic route',
  sessions: 5,
  minutes: 5,
  count: 40,
} satisfies Goal;
const offer = {
  question: 'Which walking year would you look forward to?',
  reaction: 'We can leave plenty of room for travel and rainy days.',
  targets: [walk, { ...walk, sessions: 3 }, { ...walk, sessions: 7, minutes: 4 }],
};
const opening: QuizAnswer[] = [
  { question: 'What would you like more of?', answer: 'Move more' },
  { dimension: 'outcome', question: 'Which movement?', answer: 'Walking' },
  {
    dimension: 'enjoyment',
    question: 'What would make walking feel worth repeating?',
    answer: 'Enjoy a route or scenery',
  },
  { dimension: 'experience', question: 'How often have you walked lately?', answer: 'Twice a week' },
];
const request = (answers: QuizAnswer[], goal?: Goal): DiscoveryRequest => ({
  answers,
  goal,
  workshop: true,
  requestId: crypto.randomUUID(),
  minutesPerWeek: 30,
});
const horizon: QuizAnswer = { dimension: 'horizon', question: offer.question, answer: goalLabel(walk) };
const routine: QuizAnswer[] = [
  ...opening,
  horizon,
  { dimension: 'cue', question: 'When would walking fit best most days?', answer: 'Right after waking up' },
  {
    dimension: 'personal_value',
    question: 'What do you want to get from this?',
    answer: 'Fresh air before work',
  },
  { dimension: 'setting', question: 'What’s within reach?', answer: 'A park at the end of the street' },
];
const rerun: z.infer<typeof nextDiscovery> = {
  dimension: 'enjoyment',
  question: 'Which morning walk sounds most repeatable?',
  options: ['A scenic route with a small detour', 'A familiar street', 'A surprise stroll'],
  reaction: 'How about a walk?',
  prop: 'shoe',
  style: 'choice',
  decision: 'Pick a different route',
  unresolved: 'Nail down the first walk',
  irrelevant: ['access'],
  learned: [],
  art: [],
  hatIdea: null,
  resource: null,
};

describe('the walking interview', () => {
  it('moves from current ability and time to measurable alternatives before logistics', () => {
    expect(needsGoal(request(opening.slice(0, 2)))).toBe(false);
    expect(agenda(request(opening.slice(0, 3)))).toEqual(['experience']);
    expect(needsGoal(request(opening))).toBe(true);
    const r = offerGoal(request(opening), goalOffer.parse(offer));
    expect(r).toMatchObject({
      ready: false,
      question: {
        dimension: 'horizon',
        options: [goalLabel(walk), goalLabel(offer.targets[1]), goalLabel(offer.targets[2])],
      },
    });
    expect(needsGoal(request(routine, walk))).toBe(false);
  });
  it('rules out a daily 5 minute option with a 30 minute budget and rejects fake or unselected targets', () => {
    const tooMuch = { ...walk, sessions: 7 };
    expect(() =>
      offerGoal(request(opening), { ...offer, targets: [walk, tooMuch, offer.targets[2]] }),
    ).toThrow();
    expect(workshopQuestion.safeParse(request(routine, walk)).success).toBe(true);
    expect(workshopQuestion.safeParse(request(routine, { ...walk, count: 32 })).success).toBe(false);
    expect(workshopQuestion.safeParse(request(routine, tooMuch)).success).toBe(false);
    expect(validGoal({ ...walk, count: 53 }, 30)).toBe(false);
  });
  it('rescues a vague old draft in place and detects paraphrased choices even under different labels', () => {
    const old = request([
      ...routine.filter((a) => a !== horizon),
      { dimension: 'horizon', question: 'How big should this project be?', answer: 'A lasting daily habit' },
      { dimension: 'support', question: 'What would help?', answer: 'A tiny reward' },
      {
        dimension: 'method',
        question: 'What makes the first walk easiest to repeat?',
        answer: 'A surprise scavenger stroll with one new detail to notice each day',
      },
      {
        dimension: 'progress',
        question: 'Which sunrise walk feels most doable tomorrow?',
        answer: 'A 5-minute loop with one detail to notice',
      },
    ]);
    expect(needsGoal(old)).toBe(true);
    expect(repeated(old, 'What sounds fun?', ['Make it a surprise scavenger stroll'])).toBe(true);
    expect(repeated(old, 'How should it feel?', ['A simple 5-minute loop'])).toBe(true);
    const resumed = request([...old.answers, horizon], walk);
    expect(decideNext(resumed, rerun)).toMatchObject({ ready: false, question: { dimension: 'friction' } });
  });
  it('settles the cue and interest once, learns the barrier, gets a restart, and then stops', () => {
    const next = request([...routine], walk);
    expect(agenda(next)).not.toContain('cue');
    expect(agenda(next)).not.toContain('enjoyment');
    expect(agenda(next)).not.toContain('outcome');
    for (const dimension of ['friction', 'recovery']) {
      const response = decideNext(next, rerun);
      if (response.ready) throw Error('Stopped before a restart was chosen');
      expect(response.question.dimension).toEqual(dimension);
      next.answers.push({
        question: response.question.question,
        answer: response.question.options[0],
        dimension: response.question.dimension,
      });
    }
    expect(next.answers.length + 2).toEqual(12);
    expect(decideNext(next, rerun).ready).toBe(true);
    expect(workshopPlan.safeParse({ ...next, startDate: '2027-01-01' }).success).toBe(true);
  });
  it('clears the goal on a branch change and restores it from saved selections', () => {
    const response = offerGoal(request(opening), offer);
    if (response.ready) throw Error();
    const state: Workshop = {
      page: 'answer',
      position: 4,
      minutes: 30,
      turns: [...opening.map((a) => ({ ...a, options: [a.answer, 'Other'] })), response.question],
    };
    const picked = changeAnswer(state, goalLabel(walk));
    expect(validWorkshop(picked)).toBe(true);
    expect(requestPlan(picked).goal).toEqual(walk);
    expect(chosenGoal(changeAnswer({ ...picked, position: 1 }, 'Other').turns)).toBeUndefined();
    const bad = structuredClone(picked);
    bad.turns[4].options[0] = 'Different goal';
    expect(validWorkshop(bad)).toBe(false);
  });
});

describe('year-long measurement', () => {
  it('counts only qualifying weeks, permits missed weeks, and updates an edited week once', () => {
    let values = setTally([], 0, 5);
    values = setTally(values, 3, 4);
    expect(goalProgress(walk, values)).toBe(1);
    values = setTally(values, 3, 6);
    expect(goalProgress(walk, values)).toBe(2);
    expect(goalProgress(walk, setTally(values, 0, 0))).toBe(1);
    expect(validTallies([...values, ...values])).toBe(false);
    expect(validTallies([{ week: 99, amount: -1 }])).toBe(false);
    expect(checkpointGoal(walk, 6)).toBe('20 / 40 weeks at your pace');
  });
  it('sums completed units independently of sessions or mood and keeps revisions within budget', () => {
    const books = { kind: 'total', unit: 'books', count: 6 } satisfies Goal;
    expect(
      goalProgress(books, [
        { week: 0, amount: 2 },
        { week: 20, amount: 1 },
      ]),
    ).toBe(3);
    expect(checkpointGoal(books, 12)).toBe('6 / 6 books');
    expect(adjustGoal(books, 'easier', 30)).toMatchObject({ count: 5 });
    expect(adjustGoal(walk, 'first', 30)).toEqual(walk);
    expect(validGoal(adjustGoal({ ...walk, count: 52 }, 'bigger', 30), 30)).toBe(true);
  });
});

it('grounds volunteered facts in the original answers even if later responses forget them', () => {
  const transcript = request([
    { question: 'What is your goal?', answer: 'I walk twice a week after breakfast.', source: 'written' },
    { question: 'Why do you walk?', dimension: 'personal_value', answer: 'Fresh air' },
    { question: 'What appeals?', dimension: 'enjoyment', answer: 'Parks' },
  ]);
  transcript.facts = [
    { factor: 'experience', turn: 1, quote: 'twice a week' },
    { factor: 'rhythm', turn: 1, quote: 'after breakfast' },
    { factor: 'aim', turn: 1, quote: 'walk' },
    { factor: 'friction', turn: 1, quote: 'Late meetings' },
  ];
  expect(needsGoal(transcript)).toBe(true);
  const open = agenda({ ...transcript, goal: walk, answers: [...transcript.answers, horizon] });
  expect(open).not.toContain('cue');
  expect(open).not.toContain('experience');
  expect(open).toContain('friction');
});

it('keeps open tabs without structured target metadata from asking the goal again', () => {
  const restored = workshopQuestion.parse(request(routine));
  expect(restored.goal).toEqual(walk);
  expect(needsGoal(restored)).toBe(false);
});


it('preserves completed and partial weeks at the original pace across schedule changes', ()=>{
  const old = { ...walk, sessions:3, minutes:10 };
  const values = keepHistory([{week:0,amount:3},{week:1,amount:2},{week:3,amount:3}],old,3);
  const newGoal = {...old,sessions:5};
  expect(goalProgress(newGoal,values)).toBe(2);
  expect(goalProgress({...old,sessions:2},values)).toBe(2);
  const corrected = setTally(values,1,3);
  expect(goalProgress(newGoal,corrected)).toBe(3);
  expect(keepHistory(corrected,newGoal,5)).toEqual(corrected);
  expect(validTallies([{week:0, amount:1, sessions:0, minutes:10}])).toBe(false);
  expect(keepHistory([{week:3,amount:1}],old,3)).toEqual([{week:3,amount:1}]);
});
