import { describe, expect, it } from 'vitest';
import { agenda, missing, needsGoal } from '../lib/server/agenda';
import { type DiscoveryRequest, decideNext } from '../lib/server/workshop';
import { goalLabel, type Goal } from '../lib/goal';
import { first, openAt, planContext } from '../lib/workshop';
import { workshopQuestion } from '../lib/workshop-schema';
import { createBackup, parseBackup } from '../lib/backup';
import { buildQuickPlan } from '../lib/quick-plan';

const vision = { kind: 'practice', title: 'Feel at home swimming laps', prerequisite: 'none' } as const;
function swimmer(): DiscoveryRequest {
  return {
    workshop: true,
    guided: true,
    ambitionFirst: true,
    requestId: crypto.randomUUID(),
    minutesPerWeek: 90,
    vision,
    focus: {
      kind: 'activity',
      subject: 'swimming laps',
      reason: 'quiet time',
      role: null,
      application: null,
    },
    answers: [
      { question: first.question, answer: 'I like swimming laps for quiet time', source: 'written' },
      { question: 'What should the year look like?', dimension: 'vision', answer: vision.title },
      { question: 'When did you last swim?', dimension: 'experience', answer: 'Last month' },
      {
        question: 'What should we protect?',
        dimension: 'commitment',
        answer: 'I work rotating shifts',
        source: 'written',
      },
    ],
    facts: [{ factor: 'context', quote: 'rotating shifts', turn: 4 }],
  };
}

const question = {
  dimension: 'setting',
  question: 'Where could you get to a pool?',
  options: ['One bus away', 'Close to home', 'A short walk from work'],
  style: 'choice',
  prop: 'shoe',
  decision: 'Pool access',
  reaction: 'Let’s factor in travel.',
  resource: null,
  hatIdea: null,
  unresolved: null,
  art: [],
  learned: [],
  irrelevant: ['context'],
} as const;

describe('a plan that fits a real week', () => {
  it('distinguishes a busy schedule from actual access and uses the answers before setting a target', () => {
    const req = swimmer();
    const candidate = {
      ...question,
      options: [...question.options],
      art: [],
      learned: [],
      irrelevant: ['context' as const],
    };
    expect(agenda(req)).toEqual(['setting', 'budget', 'personal_value']);
    expect(missing(req, candidate, agenda(req))).toContain('setting');
    const budget = decideNext(req, {
      ...candidate,
      dimension: 'budget',
      question: 'What fits?',
      options: ['A pass', 'A class', 'A membership'],
    });
    expect(budget).toMatchObject({
      question: { options: expect.arrayContaining(['Skip this · plan for no new spending']) },
    });
    expect(decideNext(req, candidate)).toMatchObject({ question: { dimension: 'setting' } });
    req.answers.push(
      { dimension: 'setting', question: question.question, answer: question.options[0] },
      {
        dimension: 'personal_value',
        question: 'What would that quiet time give you?',
        answer: 'An hour just for me',
      },
    );
    expect(needsGoal(req)).toBe(false);
    req.answers.push({
      dimension: 'budget',
      question: 'What fits?',
      answer: '€25 per month',
      source: 'written',
    });
    expect(workshopQuestion.safeParse(req).success).toBe(true);
    expect(needsGoal(req)).toBe(true);
    const context = planContext(req.answers, req.focus);
    expect(context).toEqual({
      commitment: 'I work rotating shifts',
      setting: 'One bus away',
      motivation: 'An hour just for me',
      budget: '€25 per month',
    });
    expect(planContext(req.answers.slice(0, 4), req.focus)).toEqual({
      commitment: context.commitment,
      motivation: 'quiet time',
    });
  });

  it('follows the actual obstacle with a recovery and coaching preference, even after answer ten', () => {
    const req = swimmer();
    const goal: Goal = { kind: 'weeks', count: 40, activity: 'Swim laps', minutes: 20, sessions: 2 };
    req.goal = goal;
    req.answers.push(
      { dimension: 'personal_value', question: 'Why now?', answer: 'Time for me' },
      { dimension: 'setting', question: 'Where?', answer: 'By bus' },
      { dimension: 'budget', question: 'Spend?', answer: 'Free' },
      { dimension: 'horizon', question: 'Pace?', answer: goalLabel(goal) },
    );
    expect(agenda(req)).toEqual(['cue', 'friction']);
    expect(openAt([...req.answers, { dimension: 'cue' }], req.answers.length)).toBe(true);
    req.answers.push(
      { dimension: 'cue', question: 'When?', answer: 'Before the late shift', source: 'written' },
      { dimension: 'friction', question: 'What happened last time?', answer: 'Missed the bus' },
    );
    expect(agenda(req)).toEqual(['recovery', 'support']);
    req.answers.push({
      dimension: 'recovery',
      question: 'How would you restart?',
      answer: 'Take the next bus',
    });
    expect(agenda(req)).toEqual(['support']);
    req.answers.push({
      dimension: 'support',
      question: 'How should your agent respond?',
      answer: 'Only when I ask',
    });
    expect(workshopQuestion.safeParse(req).success).toBe(true);
    expect(agenda(req)).toEqual([]);
  });

  it('round-trips selected notes but rejects unrelated personal fields in restored backups', () => {
    const saved = buildQuickPlan({
      activity: 'Take a walk',
      minutes: 10,
      days: 2,
      cue: 'After work',
      obstacle: 'I forget',
      startDate: '2027-01-01',
    });
    saved.plan.context = { budget: 'Free only', support: 'Check in gently' };
    const file = createBackup(saved);
    expect(parseBackup(file).plan.context).toEqual(saved.plan.context);
    const data = JSON.parse(file);
    data.plan.context.area = 'Neighborhood';
    expect(() => parseBackup(JSON.stringify(data))).toThrow();
  });
});
