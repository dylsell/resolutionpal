import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ create: vi.fn(), configurations: [] as unknown[] }));
vi.mock('openai', () => {
  class APIError extends Error {
    status?: number;
    code?: string;
    type?: string;
    constructor(status?: number, error?: { code?: string; type?: string }) {
      super('Synthetic provider error');
      this.status = status;
      this.code = error?.code;
      this.type = error?.type;
    }
  }
  class OpenAI {
    static APIError = APIError;
    responses = { create: mock.create };
    constructor(configuration: unknown) { mock.configurations.push(configuration); }
  }
  return { default: OpenAI };
});

import OpenAI from 'openai';
import { makeFollowups, makeNextQuestion, makePlan, makePlanResult, usageCostMicros } from '../lib/server/ai';
import { QuotaStore } from '../lib/server/store';

const intake = { goal: 'PRIVATE_GOAL', motivation: 'PRIVATE_MOTIVATION', success: 'Finish three books', baseline: 'Rarely read', obstacle: 'Phone distraction', minutesPerWeek: 30, startDate: '2026-11-01' };
const input = { intake, followups: [{ id: 'q1', question: 'When?', answer: 'Morning' }, { id: 'q2', question: 'What helps?', answer: 'A reminder' }] };
const plan = {
  resourceBrief: null,
  practiceGuide: [
    { title: 'Turn one more page', detail: 'When a scene draws you in, read one more page before deciding where to stop.' },
    { title: 'Tuck away your phone', detail: 'Put your phone on the charger across the room while you read.' },
  ],
  title: 'A page at a time', resolution: 'Read a little every week', why: 'Make room to learn', successMeasure: 'Three books in 90 days', firstWeek: [{ kind: 'prepare', title: 'Choose', detail: 'Choose one book you already own', minutes: 5 }, { kind: 'prepare', title: 'Prepare', detail: 'Set it next to your chair', minutes: 5 }, { kind: 'practice', title: 'Begin', detail: 'Read a chapter', minutes: 20 }], weeklyRoutine: [{ action: 'Read', frequency: 'Three times a week', minutesPerWeek: 30 }], minimumVersion: 'Read one page', obstaclePlan: 'If the phone distracts me, put it away', milestones: [{ day: 30, title: 'One book', detail: 'Reflect on your progress' }, { day: 60, title: 'Two books', detail: 'Choose what interests you' }, { day: 90, title: 'Three books', detail: 'Celebrate your progress' }], maintenance: { checkIn: 'At the start of each month, count the weeks I read.', adjust: 'Keep the current pace if it fits, or try one short session per week.' }, reflection: 'What made reading easier?', encouragement: 'A little time counts',
};
const { practiceGuide, ...commonPlan } = plan;
const coachedPlan = {
  ...commonPlan,
  weeklyRoutine: commonPlan.weeklyRoutine.map(action => ({ ...action, sessionsPerWeek: 3, minutesPerSession: 10 })),
  firstSession: {
    steps: ['Read a page and circle one possible clue.', 'State one reason it might matter before turning the page.'],
    doneWhen: 'I have read five pages and found a clue to watch for.',
    adjustIf: { signal: 'Two character names start to blur together.', change: 'Put one short role next to each name in the margin.' },
  },
};
function withModelRecipe<T extends { firstSession: typeof coachedPlan.firstSession }>(value: T, finishAfterMinutes: number | null = null) {
  return { ...value, firstSession: { ...value.firstSession, finishAfterMinutes } };
}

const success = (value: unknown) => ({ status: 'completed', output_text: JSON.stringify(value), usage: { input_tokens: 100, output_tokens: 100 } });
const stores: QuotaStore[] = [];
function store(dailyMicros = 5_000_000) { const result = new QuotaStore(':memory:', { dailyMicros, monthlyMicros: 15_000_000 }); stores.push(result); return result; }

beforeEach(() => { vi.stubEnv('OPENAI_API_KEY', 'test-only-not-a-real-key'); mock.create.mockReset(); mock.configurations.length = 0; });
afterEach(() => { stores.splice(0).forEach((db) => db.close()); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('adaptive interview', () => {
  const opening = { question: 'What would you like to make room for?', answer: 'Learning something' };
  const focus = { question: 'What would you like to learn?', answer: 'Practise basic German' };
  const writtenFocus = {
    ...focus,
    dimension: 'outcome' as const,
    decision: 'Pick the kind of language practice they want to use.',
    answer: 'I want to order coffee in German before my trip, especially asking which pastries are available and whether they contain nuts.',
    source: 'written' as const,
  };
  const next = { question: 'Where are you starting with a new language?', options: ['Brand new', 'I know a few phrases', 'I want to pick it back up'] };
  const modelNext = { ...next, dimension: 'experience' as const, decision: 'Choose a first practice exercise at the right experience level.' };
  const grounded = { targetEvidence: 'German', appeal: 'not_relevant', appealEvidence: null, starterAccess: 'not_needed' };
  const modelOutput = { ...grounded, ...modelNext };

  it('carries the full transcript and decision notes through to the next round', async () => {
    mock.create.mockResolvedValueOnce(success(modelOutput));
    const answers = [opening, writtenFocus];
    await expect(makeNextQuestion(answers, store())).resolves.toEqual(modelNext);
    expect(mock.create).toHaveBeenCalledTimes(1);
    const request = mock.create.mock.calls[0][0];
    expect(JSON.parse(request.input)).toEqual({ answers, latestChoice: writtenFocus.answer, remainingQuestions: 8 });
    expect(request.text.format.name).toBe('next_question');
    expect(request.store).toBe(false);
  });

  it('excludes a previously settled practical question and leaves other choices adaptive', async () => {
    const effort = { ...writtenFocus, dimension: 'method' as const };
    mock.create.mockResolvedValueOnce(success(modelOutput));
    await expect(makeNextQuestion([opening, effort], store())).resolves.toEqual(modelNext);
    expect(mock.create.mock.calls[0][0].text.format.schema.properties.dimension.enum).not.toContain('method');
  });

  it('recovers a missing outcome even when a method answer used the outcome slot', async () => {
    const opening = { question: 'What would you like to make room for?', answer: 'Make something' };
    const method = { question: 'How do you want to start?', answer: 'A beginner kit', dimension: 'outcome' as const };
    const project = {
      dimension: 'outcome', question: 'What would be fun to put together?',
      options: ['A little reading nook', 'A wind-up model', 'A small wooden lamp'],
      decision: 'Identify the object the project will make.',
    };
    const unresolved = { targetEvidence: null, appeal: 'unknown', appealEvidence: null, starterAccess: 'not_needed' };
    mock.create.mockResolvedValueOnce(success({ ...modelOutput, ...unresolved })).mockResolvedValueOnce(success({ ...project, ...unresolved }));
    await expect(makeNextQuestion([opening, method], store())).resolves.toEqual(project);
    expect(mock.create.mock.calls[1][0].instructions).toContain('Use outcome for an unspecified activity');
  });

  it('requires an enjoyment question before logistics when taste would change the specific project', async () => {
    const opening = { question: 'What would you like to make room for?', answer: 'Make something' };
    const answer = { question: 'What would be fun to put together?', answer: 'A little reading nook', dimension: 'outcome' as const };
    const taste = {
      dimension: 'enjoyment', question: 'What kind of reading nook would you enjoy building?',
      options: ['A mossy forest hideaway', 'A warm bookshop', 'A space station library'],
      decision: 'Choose a subject and mood to narrow the project.',
    };
    const needTaste = { targetEvidence: 'reading nook', appeal: 'unknown', appealEvidence: null, starterAccess: 'not_needed' };
    mock.create.mockResolvedValueOnce(success({ ...modelOutput, ...needTaste })).mockResolvedValueOnce(success({ ...taste, ...needTaste }));
    await expect(makeNextQuestion([opening, answer], store())).resolves.toEqual(taste);
  });

  it('asks about starter access once the outcome and taste are clear', async () => {
    const answers = [
      opening,
      { question: 'What would you like to build?', answer: 'A miniature library from a kit', dimension: 'outcome' as const },
      { question: 'What style?', answer: 'A dark, wood-panelled library', dimension: 'enjoyment' as const },
    ];
    const starter = {
      dimension: 'resources', decision: 'Confirm how to obtain starter supplies.',
      question: 'Where are you with the kit?',
      options: ['I already have one', 'Help me choose and buy one', 'I can borrow one'],
    };
    const state = { targetEvidence: 'A miniature library', appeal: 'known', appealEvidence: 'dark, wood-panelled library', starterAccess: 'unknown' };
    mock.create.mockResolvedValueOnce(success({ ...modelOutput, ...state })).mockResolvedValueOnce(success({ ...starter, ...state }));
    await expect(makeNextQuestion(answers, store())).resolves.toEqual(starter);
  });

  it('requires quoted evidence to come from a selected answer', async () => {
    mock.create.mockResolvedValueOnce(success({ ...modelOutput, targetEvidence: 'Portuguese' })).mockResolvedValueOnce(success(modelOutput));
    await expect(makeNextQuestion([opening, writtenFocus], store())).resolves.toEqual(modelNext);
    expect(mock.create.mock.calls[1][0].instructions).toContain('Quote evidence only from the answers');
  });

  it.each([
    { ...modelNext, question: 'WHAT WOULD YOU LIKE TO LEARN?' },
    { ...modelNext, options: ['Brand new', 'BRAND NEW!', 'Picking it back up'] },
  ])('rejects unusable questions or duplicate choices', async (invalid) => {
    mock.create.mockResolvedValueOnce(success({ ...grounded, ...invalid }));
    await expect(makeNextQuestion([opening, focus], store())).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ...modelNext, question: 'Which language would you' },
    { ...modelNext, options: [next.options[0], next.options[1], 'One heavier piece of equipment, like adjustable dumbbells or a kettlebel'] },
  ])('repairs a possibly cut-off question or answer before returning it', async (invalid) => {
    mock.create.mockResolvedValueOnce(success({ ...grounded, ...invalid })).mockResolvedValueOnce(success(modelOutput));
    await expect(makeNextQuestion([opening, focus], store())).resolves.toEqual(modelNext);
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('last response was cut off');
  });

  it('plans from the complete quiz transcript with written answers intact and validates its chosen time budget', async () => {
    const answers = [
      opening,
      writtenFocus,
      { question: next.question, answer: next.options[0] },
      { question: 'What would you like to be able to do?', answer: 'Have a short conversation' },
      { question: 'What makes regular practice difficult?', answer: 'Unpredictable evenings' },
      { question: 'What would fit a changing schedule?', answer: 'I can practice while I wait for the kettle to boil.', source: 'written' as const },
      { question: 'What practice would you look forward to?', answer: 'Listen to dialogue and repeat it aloud' },
      { question: 'When do you usually have a gap?', answer: 'On my lunch break' },
      { question: 'What counts as progress?', answer: 'I can order a latte and ask about almonds without notes.', source: 'written' as const },
      { question: 'What would still fit on a busy day?', answer: 'Say one line out loud' },
    ];
    const quiz = { answers, minutesPerWeek: 20, startDate: '2026-11-19' };
    const valid = {
      ...plan,
      firstWeek: plan.firstWeek.map(action => ({ ...action, minutes: 5 })),
      weeklyRoutine: plan.weeklyRoutine.map(action => ({ ...action, minutesPerWeek: 20 })),
    };
    mock.create.mockResolvedValueOnce(success(plan)).mockResolvedValueOnce(success(valid));
    await expect(makePlan(quiz, store())).resolves.toEqual(valid);
    expect(JSON.parse(mock.create.mock.calls[0][0].input)).toEqual(quiz);
    expect(mock.create.mock.calls[1][0].instructions).toContain('firstWeek exceeded 20 minutes');
  });
});

describe('bounded model generation', () => {
  it('preserves a domain-neutral lookup for an essential resource', async () => {
    const projectPlan = {
      ...plan,
      firstWeek: [{ kind: 'acquire', title: 'Find a cable kit', detail: 'Look for connectors that fit your board.', minutes: 5 }, plan.firstWeek[2]],
      resourceBrief: {
        actionIndex: 0,
        title: 'Find a solder-free patch cable kit',
        purpose: 'Make the first pedalboard build without buying a soldering iron.',
        query: 'beginner solder free patch cable kit',
        scope: 'anywhere',
      },
    };
    mock.create.mockResolvedValueOnce(success(projectPlan));

    await expect(makePlan(input, store())).resolves.toEqual(projectPlan);
  });

  it('returns a clarification without a plan and uses the submitted choice on the next attempt', async () => {
    const db = store();
    const quiz = {
      answers: [
        { question: 'What area interests you?', answer: 'Make something' },
        { question: 'How do you want to start?', answer: 'Try a beginner template' },
      ],
      minutesPerWeek: 30,
      startDate: '2027-01-01',
    };
    const clarification = {
      question: 'What would you like to make first?',
      options: ['A set of illustrated postcards', 'A short photo zine', 'A decorated tote bag'],
    };
    mock.create.mockResolvedValueOnce(success({ clarification, plan: null, starterAccess: 'not_needed', resourceEvidence: null }));
    await expect(makePlanResult(quiz, db)).resolves.toEqual({ clarification });
    expect(mock.create).toHaveBeenCalledTimes(1);

    const chosen = { question: clarification.question, answer: clarification.options[0] };
    const postCardPlan = {
      ...coachedPlan,
      title: 'Illustrated postcards',
      firstWeek: [{ kind: 'practice', title: 'Illustrate one postcard', detail: 'Draw one object on a postcard.', minutes: 12 }],
      firstSession: {
        steps: ['Trace a rectangle on a scrap of card.', 'Draw one kitchen object using its biggest shape first.'],
        doneWhen: 'There is a complete outline with one detail on the card.',
        adjustIf: { signal: 'The outline keeps running past the edge.', change: 'Block out the shape with a smaller rectangle and start inside it.' },
      },
    };
    mock.create.mockResolvedValueOnce(success({ plan: withModelRecipe(postCardPlan), clarification: null, starterAccess: 'not_needed', resourceEvidence: null }));
    await expect(makePlanResult(quiz, db, chosen)).resolves.toEqual({ plan: postCardPlan });
    expect(JSON.parse(mock.create.mock.calls[1][0].input)).toMatchObject({ clarification: chosen });
    expect(mock.create).toHaveBeenCalledTimes(2);
  });

  it('requires a usable lookup when the plan audit says the necessary starter resource is missing', async () => {
    const quiz = {
      answers: [{ question: 'What do you want to do?', answer: 'Make a miniature library from a kit' }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const acquisition = { kind: 'acquire', title: 'Find a tiny library kit', detail: 'Choose one with glue and instructions.', minutes: 5 };
    const resourceBrief = {
      actionIndex: 0, title: 'Complete beginner kit for a tiny library', purpose: 'Look for a kit that includes glue and instructions.',
      query: 'buy beginner miniature library kit includes glue', scope: 'anywhere',
    };
    const validPlan = {
      ...coachedPlan,
      firstWeek: [acquisition, { kind: 'practice', title: 'Dry-fit the first shelf', detail: 'Build the first shelf from the kit.', minutes: 20 }],
      firstSession: {
        steps: ['Lay the side panels flat and match their slots.', 'Slide the lowest shelf into both slots before adding adhesive.'],
        doneWhen: 'The first shelf sits level between the two panels.',
        adjustIf: { signal: 'One shelf tab stops short of its slot.', change: 'Flip the shelf over and check for adhesive or scrap in the slot.' },
      },
      resourceBrief,
    };
    const audit = { starterAccess: 'need_to_find', resourceEvidence: null, clarification: null };
    mock.create.mockResolvedValueOnce(success({ ...audit, plan: withModelRecipe(coachedPlan) })).mockResolvedValueOnce(success({ ...audit, plan: withModelRecipe(validPlan) }));
    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan: validPlan });
    expect(mock.create.mock.calls[1][0].instructions).toContain('matching resourceBrief');
  });

  it.each([
    ['too few instructions', [coachedPlan.firstSession.steps[0]]],
    ['duplicate instructions', ['Read a page and circle one possible clue!', 'read a page and circle one possible clue.']],
  ])('repairs first sessions with %s using a bounded retry', async (_description, steps) => {
    const quiz = {
      answers: [{ question: 'What do you want to read?', answer: 'A mystery already on my shelf' }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const envelope = { starterAccess: 'not_needed', resourceEvidence: null, clarification: null };
    mock.create
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe({ ...coachedPlan, firstSession: { ...coachedPlan.firstSession, steps } }) }))
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe(coachedPlan) }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan: coachedPlan });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('distinct, short firstSession steps');
  });

  it('uses the actual routine dose when a generated total disagrees', async () => {
    const quiz = {
      answers: [{ question: 'What do you want to read?', answer: 'A mystery already on my shelf' }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const routine = coachedPlan.weeklyRoutine[0];
    const envelope = { starterAccess: 'not_needed', resourceEvidence: null, clarification: null };
    mock.create
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe({
        ...coachedPlan, weeklyRoutine: [{ ...routine, minutesPerWeek: 20, minutesPerSession: 15 }],
      }) }))
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe({
        ...coachedPlan, weeklyRoutine: [{ ...routine, minutesPerWeek: 20 }],
      }) }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({ plan: coachedPlan });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('weeklyRoutine exceeded 30 minutes');
  });

  it('keeps a duration-only finish free of extra requirements and checks it against the practice time', async () => {
    const quiz = {
      answers: [{ question: 'What counts as practice?', answer: 'Exactly ten minutes of reading, even without a note.' }],
      minutesPerWeek: 30, startDate: '2027-01-01',
    };
    const readingPlan = { ...coachedPlan, firstWeek: [{ ...coachedPlan.firstWeek[2], minutes: 10 }] };
    const envelope = { starterAccess: 'not_needed', resourceEvidence: null, clarification: null };
    mock.create
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe(readingPlan, 11) }))
      .mockResolvedValueOnce(success({ ...envelope, plan: withModelRecipe(readingPlan, 10) }));

    await expect(makePlanResult(quiz, store())).resolves.toEqual({
      plan: {
        ...readingPlan,
        firstSession: { ...readingPlan.firstSession, doneWhen: 'You’ve spent 10 minutes doing the activity.' },
      },
    });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[1][0].instructions).toContain('time-based finish cannot exceed');
  });

  it('disables provider storage and SDK retries, validates output, and records actual known usage', async () => {
    const db = store(); mock.create.mockResolvedValueOnce(success(plan));
    await expect(makePlan(input, db)).resolves.toEqual(plan);
    expect(mock.configurations[0]).toMatchObject({ maxRetries: 0, timeout: 25_000 });
    expect(mock.create.mock.calls[0][0]).toMatchObject({ store: false, max_output_tokens: 3000, reasoning: { effort: 'low' } });
    expect(db.db.prepare('SELECT amount_micros,reconciled FROM reservations').get()).toEqual({ amount_micros: usageCostMicros(100, 100), reconciled: 1 });
  });

  it('reserves a retry separately and retains the unknown first attempt charge', async () => {
    const db = store();
    mock.create.mockRejectedValueOnce(new Error('Timeout with unknown provider usage')).mockResolvedValueOnce(success(plan));
    await expect(makePlan(input, db)).resolves.toEqual(plan);
    const rows = db.db.prepare('SELECT amount_micros,reconciled FROM reservations ORDER BY rowid').all() as { amount_micros: number; reconciled: number }[];
    expect(rows).toHaveLength(2); expect(rows[0].reconciled).toBe(0); expect(rows[0].amount_micros).toBeGreaterThan(usageCostMicros(100, 100)); expect(rows[1].reconciled).toBe(1);
  });

  it.each([
    { code: 'credit_balance_exhausted', type: 'insufficient_quota' },
    { code: 'insufficient_quota' },
    { type: 'insufficient_quota' },
  ])('releases only explicit billing-rejected usage and skips retry: %j', async (details) => {
    const db = store();
    mock.create.mockRejectedValue(new OpenAI.APIError(429, details, 'Synthetic billing rejection', new Headers()));
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(1);
    expect(db.db.prepare('SELECT amount_micros,reconciled,input_tokens,output_tokens FROM reservations').all()).toEqual([{ amount_micros: 0, reconciled: 1, input_tokens: 0, output_tokens: 0 }]);
    expect(db.db.prepare("SELECT count FROM events WHERE event='ai_plan_billing_quota'").get()).toEqual({ count: 1 });
  });

  it('keeps follow-up fallback available on an explicit billing rejection without charging an unused reservation', async () => {
    const db = store();
    mock.create.mockRejectedValue(new OpenAI.APIError(429, { code: 'credit_balance_exhausted', type: 'insufficient_quota' }, 'Synthetic billing rejection', new Headers()));
    await expect(makeFollowups(intake, db)).resolves.toMatchObject({ fallback: true });
    expect(mock.create).toHaveBeenCalledTimes(1);
    expect(db.db.prepare('SELECT amount_micros,reconciled FROM reservations').get()).toEqual({ amount_micros: 0, reconciled: 1 });
  });

  it.each([{ code: 'rate_limit_exceeded' }, {}])('stops fast on other 429 responses while holding unknown usage: %j', async (details) => {
    const db = store();
    mock.create.mockRejectedValue(new OpenAI.APIError(429, details, 'Synthetic rate limit', new Headers()));
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(1);
    const row = db.db.prepare('SELECT amount_micros,reconciled FROM reservations').get() as { amount_micros: number; reconciled: number };
    expect(row.reconciled).toBe(0); expect(row.amount_micros).toBeGreaterThan(0);
    expect(db.db.prepare("SELECT count FROM events WHERE event='ai_plan_billing_quota'").get()).toBeUndefined();
  });

  it('does not release a non-429 failure merely because a billing-like code is present', async () => {
    const db = store();
    mock.create.mockRejectedValueOnce(new OpenAI.APIError(500, { code: 'insufficient_quota' }, 'Synthetic ambiguous server failure', new Headers())).mockResolvedValueOnce(success(plan));
    await expect(makePlan(input, db)).resolves.toEqual(plan);
    const rows = db.db.prepare('SELECT amount_micros,reconciled FROM reservations ORDER BY rowid').all() as { amount_micros: number; reconciled: number }[];
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(rows).toHaveLength(2); expect(rows[0].reconciled).toBe(0); expect(rows[0].amount_micros).toBeGreaterThan(0); expect(rows[1].reconciled).toBe(1);
  });

  it('never returns an invented final plan when attempts fail', async () => {
    const db = store(); mock.create.mockRejectedValue(new Error('Provider outage'));
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(db.db.prepare('SELECT COUNT(*) AS count FROM reservations WHERE reconciled=0').get()).toEqual({ count: 2 });
  });

  it('rejects a generated plan that exceeds the user’s time budget', async () => {
    const db = store(); mock.create.mockResolvedValue(success({ ...plan, weeklyRoutine: [{ action: 'Read', frequency: 'Daily', minutesPerWeek: 300 }] }));
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(2);
  });

  it.each([
    { field: 'firstWeek', category: 'first_week_budget', invalid: { ...plan, firstWeek: [{ ...plan.firstWeek[0], minutes: 6 }, ...plan.firstWeek.slice(1)] } },
    { field: 'weeklyRoutine', category: 'weekly_budget', invalid: { ...plan, weeklyRoutine: [{ action: 'Read', frequency: 'Three times a week', minutesPerWeek: 31 }] } },
  ])('repairs a rejected $field budget with specific bounded feedback and a fresh reservation', async ({ field, category, invalid }) => {
    const db = store();
    const reserve = vi.spyOn(db, 'reserve');
    mock.create.mockResolvedValueOnce(success(invalid)).mockResolvedValueOnce(success(plan));
    await expect(makePlan(input, db)).resolves.toEqual(plan);
    expect(mock.create).toHaveBeenCalledTimes(2);
    expect(mock.create.mock.calls[0][0].instructions).not.toContain('REPAIR REQUIRED');
    expect(mock.create.mock.calls[1][0].instructions).toContain(`${field} exceeded 30 minutes`);
    expect(mock.create.mock.calls[1][0].instructions).toContain('firstWeek total <= 30 AND weeklyRoutine total <= 30');
    expect(mock.create.mock.calls[1][0]).toMatchObject({ max_output_tokens: 3000, store: false });
    expect(reserve.mock.calls[1][1]).toBeGreaterThan(reserve.mock.calls[0][1]);
    expect(db.db.prepare('SELECT count FROM events WHERE event=?').get(`ai_plan_invalid_${category}`)).toEqual({ count: 1 });
  });

  it('repairs a plan with no regular first-week action while keeping recovery and maintenance', async () => {
    const conditional = {
      ...plan,
      firstWeek: [
        { kind: 'practice', title: 'Use the fallback', detail: 'If you are tired, read one page.', minutes: 5 },
      ],
    };
    mock.create.mockResolvedValueOnce(success(conditional)).mockResolvedValueOnce(success(plan));
    await expect(makePlan(input, store())).resolves.toEqual(plan);
    expect(mock.create.mock.calls[1][0].instructions).toContain('Include at least one concrete one-time action');
  });

  it('offers prepared follow-up questions after one failure, retaining the reservation', async () => {
    const db = store(); mock.create.mockRejectedValue(new Error('Timeout'));
    const result = await makeFollowups(intake, db);
    expect(result.fallback).toBe(true); expect(result.questions.map((q) => q.id)).toEqual(['q1', 'q2']);
    expect(mock.create).toHaveBeenCalledTimes(1);
    expect(db.db.prepare('SELECT reconciled FROM reservations').get()).toEqual({ reconciled: 0 });
  });

  it('uses fallback questions without a key and makes no provider request', async () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    const db = store(); await expect(makeFollowups(intake, db)).resolves.toMatchObject({ fallback: true });
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).not.toHaveBeenCalled();
    expect(db.db.prepare('SELECT COUNT(*) AS count FROM reservations').get()).toEqual({ count: 0 });
  });

  it('makes no provider request when the durable budget cannot be reserved', async () => {
    const db = store(0);
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
    await expect(makeFollowups(intake, db)).resolves.toMatchObject({ fallback: true });
    expect(mock.create).not.toHaveBeenCalled();
  });

  it('keeps overlapping in-flight generations within the same allowance', async () => {
    const db = store(50_000);
    const release: ((value: ReturnType<typeof success>) => void)[] = [];
    mock.create.mockImplementation(() => new Promise((resolve) => release.push(resolve)));
    const running = Promise.allSettled(Array.from({ length: 10 }, () => makePlan(input, db)));
    const reserved = db.db.prepare('SELECT SUM(amount_micros) AS total FROM reservations').get() as { total: number };
    expect(reserved.total).toBeLessThanOrEqual(50_000);
    expect(release.length).toBeGreaterThan(0);
    expect(release.length).toBeLessThan(10);
    release.forEach((resolve) => resolve(success(plan)));
    const outcomes = await running;
    expect(outcomes.filter((result) => result.status === 'fulfilled')).toHaveLength(release.length);
    for (const result of outcomes) if (result.status === 'rejected') expect(result.reason).toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
  });

  it('fails closed without another AI call when usage storage fails', async () => {
    const db = store(); mock.create.mockResolvedValue(success(plan));
    vi.spyOn(db, 'reconcile').mockImplementation(() => { throw new Error('Disk unavailable'); });
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(1);
  });

  it('does not persist personal answers or log raw provider errors', async () => {
    const db = store(); mock.create.mockRejectedValue(new Error('PRIVATE_GOAL PRIVATE_MOTIVATION'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(makePlan(input, db)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    const stored = JSON.stringify(['reservations', 'events', 'requests', 'rate_limits'].flatMap((table) => db.db.prepare(`SELECT * FROM ${table}`).all()));
    expect(stored).not.toContain('PRIVATE_'); expect(log).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled(); expect(warn).not.toHaveBeenCalled();
  });
});
