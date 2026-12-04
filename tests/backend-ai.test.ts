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
import { makeFollowups, makeNextQuestion, makePlan, usageCostMicros } from '../lib/server/ai';
import { QuotaStore } from '../lib/server/store';

const intake = { goal: 'PRIVATE_GOAL', motivation: 'PRIVATE_MOTIVATION', success: 'Finish three books', baseline: 'Rarely read', obstacle: 'Phone distraction', minutesPerWeek: 30, startDate: '2026-11-01' };
const input = { intake, followups: [{ id: 'q1', question: 'When?', answer: 'Morning' }, { id: 'q2', question: 'What helps?', answer: 'A reminder' }] };
const plan = {
  resourceBrief: null,
  practiceGuide: [
    { title: 'Turn one more page', detail: 'When a scene draws you in, read one more page before deciding where to stop.' },
    { title: 'Tuck away your phone', detail: 'Put your phone on the charger across the room while you read.' },
  ],
  title: 'A page at a time', resolution: 'Read a little every week', why: 'Make room to learn', successMeasure: 'Three books in 90 days', firstWeek: [{ title: 'Choose', detail: 'Choose one book', minutes: 5 }, { title: 'Prepare', detail: 'Set it next to your chair', minutes: 5 }, { title: 'Begin', detail: 'Read a chapter', minutes: 20 }], weeklyRoutine: [{ action: 'Read', frequency: 'Three times a week', minutesPerWeek: 30 }], minimumVersion: 'Read one page', obstaclePlan: 'If the phone distracts me, put it away', milestones: [{ day: 30, title: 'One book', detail: 'Reflect on your progress' }, { day: 60, title: 'Two books', detail: 'Choose what interests you' }, { day: 90, title: 'Three books', detail: 'Celebrate your progress' }], maintenance: { checkIn: 'At the start of each month, count the weeks I read.', adjust: 'Keep the current pace if it fits, or try one short session per week.' }, reflection: 'What made reading easier?', encouragement: 'A little time counts',
};
const success = (value: unknown) => ({ status: 'completed', output_text: JSON.stringify(value), usage: { input_tokens: 100, output_tokens: 100 } });
const stores: QuotaStore[] = [];
function store(dailyMicros = 5_000_000) { const result = new QuotaStore(':memory:', { dailyMicros, monthlyMicros: 15_000_000 }); stores.push(result); return result; }

beforeEach(() => { vi.stubEnv('OPENAI_API_KEY', 'test-only-not-a-real-key'); mock.create.mockReset(); mock.configurations.length = 0; });
afterEach(() => { stores.splice(0).forEach((db) => db.close()); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('adaptive interview', () => {
  const opening = { question: 'What would you like to make room for?', answer: 'Learning something' };
  const focus = { question: 'What would you like to learn?', answer: 'A new language' };
  const writtenFocus = {
    ...focus,
    dimension: 'outcome' as const,
    decision: 'Pick the kind of language practice they want to use.',
    answer: 'I want to order coffee in German before my trip, especially asking which pastries are available and whether they contain nuts.',
    source: 'written' as const,
  };
  const next = { question: 'Where are you starting with a new language?', options: ['Brand new', 'I know a few phrases', 'I want to pick it back up'] };
  const modelNext = { ...next, dimension: 'experience' as const, decision: 'Choose a first practice exercise at the right experience level.' };

  it('carries the full transcript and decision notes through to the next round', async () => {
    mock.create.mockResolvedValueOnce(success(modelNext));
    const answers = [opening, writtenFocus];
    await expect(makeNextQuestion(answers, store())).resolves.toEqual(modelNext);
    expect(mock.create).toHaveBeenCalledTimes(1);
    const request = mock.create.mock.calls[0][0];
    expect(JSON.parse(request.input)).toEqual({ answers, latestChoice: writtenFocus.answer, remainingQuestions: 8 });
    expect(request.text.format.name).toBe('next_question');
    expect(request.store).toBe(false);
  });

  it('rejects a reused dimension and takes a different one without enforcing an order', async () => {
    mock.create.mockResolvedValueOnce(success({ ...modelNext, dimension: 'outcome' })).mockResolvedValueOnce(success(modelNext));
    await expect(makeNextQuestion([opening, writtenFocus], store())).resolves.toEqual(modelNext);
    expect(mock.create.mock.calls[0][0].text.format.schema.properties.dimension.enum).not.toContain('outcome');
    expect(mock.create.mock.calls[1][0].instructions).toContain('unused dimension');
  });

  it.each([
    { ...modelNext, question: 'WHAT WOULD YOU LIKE TO LEARN?' },
    { ...modelNext, options: ['Brand new', 'BRAND NEW!', 'Picking it back up'] },
  ])('rejects unusable questions or duplicate choices', async (invalid) => {
    mock.create.mockResolvedValueOnce(success(invalid));
    await expect(makeNextQuestion([opening, focus], store())).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ...modelNext, question: 'Which language would you' },
    { ...modelNext, options: [next.options[0], next.options[1], 'One heavier piece of equipment, like adjustable dumbbells or a kettlebel'] },
  ])('repairs a possibly cut-off question or answer before returning it', async (invalid) => {
    mock.create.mockResolvedValueOnce(success(invalid)).mockResolvedValueOnce(success(modelNext));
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
      resourceBrief: {
        title: 'Find a solder-free patch cable kit',
        purpose: 'Make the first pedalboard build without buying a soldering iron.',
        query: 'beginner solder free patch cable kit',
        scope: 'anywhere',
      },
    };
    mock.create.mockResolvedValueOnce(success(projectPlan));

    await expect(makePlan(input, store())).resolves.toEqual(projectPlan);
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
        { title: 'Use the fallback', detail: 'If you are tired, read one page.', minutes: 5 },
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
