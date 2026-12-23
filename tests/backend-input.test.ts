import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eventSchema, followupRequestSchema, intakeSchema, nextQuestionRequestSchema, planRequestSchema, validatePlan } from '../lib/schemas';
import { apiError, checkOrigin, createContext, readJson } from '../lib/server/http';
import { getStore, type QuotaStore } from '../lib/server/store';

const intake = { goal: 'Read more', motivation: 'I miss learning', success: 'Finish three books', baseline: 'Rarely read', obstacle: 'Phone distraction', minutesPerWeek: 30, startDate: '2026-11-01' };
const plan = { resourceBrief: null, practiceGuide: [{ title: 'Get past the first page', detail: 'Start with a short chapter.' }, { title: 'Keep the book in reach', detail: 'Leave it on the arm of the chair.' }], title: 'A page at a time', resolution: 'Read a little every week', why: 'Make room to learn', successMeasure: 'Three books in 90 days', firstWeek: [{ kind: 'prepare', title: 'Choose', detail: 'Choose one book you already own', minutes: 5 }, { kind: 'prepare', title: 'Prepare', detail: 'Set it next to your chair', minutes: 5 }, { kind: 'practice', title: 'Begin', detail: 'Read a chapter', minutes: 20 }], weeklyRoutine: [{ action: 'Read', frequency: 'Three times a week', minutesPerWeek: 30 }], minimumVersion: 'Read one page', obstaclePlan: 'If the phone distracts me, put it away', milestones: [{ day: 30, title: 'One book', detail: 'Reflect on your progress' }, { day: 60, title: 'Two books', detail: 'Choose what interests you' }, { day: 90, title: 'Three books', detail: 'Celebrate your progress' }], maintenance: { checkIn: 'At the start of each month, count the weeks I read.', adjust: 'Keep the current pace if it fits, or try one short session per week.' }, reflection: 'What made reading easier?', encouragement: 'A little time counts' };
const stores = new Set<QuotaStore>();
const dirs: string[] = [];
afterEach(() => {
  stores.forEach((db) => db.close()); stores.clear();
  dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
  vi.unstubAllEnvs();
});

function configureStore() {
  const dir = mkdtempSync(join(tmpdir(), 'rp-http-')); dirs.push(dir);
  vi.stubEnv('DATA_DIR', dir);
  vi.stubEnv('RATE_LIMIT_SECRET', 'test-only-rate-limit-key-0123456789');
}

describe('input and generated plan contracts', () => {
  it('accepts complete intake but rejects impossible dates, overlong answers and unknown fields', () => {
    expect(intakeSchema.safeParse(intake).success).toBe(true);
    expect(intakeSchema.safeParse({ ...intake, startDate: '2026-02-30' }).success).toBe(false);
    expect(intakeSchema.safeParse({ ...intake, goal: 'x'.repeat(501) }).success).toBe(false);
    expect(intakeSchema.safeParse({ ...intake, model: 'anything' }).success).toBe(false);
    expect(intakeSchema.safeParse({ ...intake, minutesPerWeek: -1 }).success).toBe(false);
  });

  it('requires a UUID and two distinct answer IDs', () => {
    expect(followupRequestSchema.safeParse({ intake, requestId: 'invalid' }).success).toBe(false);
    expect(planRequestSchema.safeParse({ intake, requestId: 'e2bcdaf0-a8a5-492a-96aa-b89585db814f', followups: [{ id: 'q1', question: 'When?', answer: 'Mornings' }, { id: 'q1', question: 'When?', answer: 'Evenings' }] }).success).toBe(false);
  });

  it('accepts nine prior answers for question ten and requires a complete quiz for a plan', () => {
    const requestId = 'e2bcdaf0-a8a5-492a-96aa-b89585db814f';
    const turns = Array.from({ length: 10 }, (_, i) => ({
      question: `Question ${i + 1}?`,
      answer: `Answer ${i + 1}`,
    }));
    expect(nextQuestionRequestSchema.safeParse({ answers: turns.slice(0, 9), requestId }).success).toBe(true);
    expect(nextQuestionRequestSchema.safeParse({ answers: turns, requestId }).success).toBe(false);

    const commitment = { minutesPerWeek: 30, startDate: '2026-12-03', requestId };
    expect(planRequestSchema.safeParse({ ...commitment, answers: turns }).success).toBe(true);
    expect(planRequestSchema.safeParse({ ...commitment, answers: turns.slice(0, 9) }).success).toBe(false);
    expect(planRequestSchema.safeParse({ ...commitment, answers: turns.slice(0, 6) }).success).toBe(true);

    const clarification = { question: 'What do you want to make?', answer: 'A folded photo zine' };
    expect(planRequestSchema.safeParse({ ...commitment, answers: turns, clarify: true, clarification }).success).toBe(true);
    expect(planRequestSchema.safeParse({ ...commitment, answers: turns, clarification }).success).toBe(false);
  });

  it('allows an adaptive four-answer plan and validates its optional accepted preview', () => {
    const requestId = 'e2bcdaf0-a8a5-492a-96aa-b89585db814f';
    const answers = Array.from({ length: 4 }, (_, index) => ({ question: `Question ${index + 1}?`, answer: `Choice ${index + 1}` }));
    const preview = {
      direction: 'Try projects with simple mechanisms all year.',
      firstMove: 'Dry-fit the first two pieces of a cardboard marble run.',
      reason: 'Start with the cardboard already on hand.',
    };
    const commitment = { answers, minutesPerWeek: 30, startDate: '2026-12-03', requestId, clarify: true };
    expect(nextQuestionRequestSchema.safeParse({ answers, requestId, adaptive: true }).success).toBe(true);
    expect(planRequestSchema.safeParse({ ...commitment, adaptive: true }).success).toBe(true);
    expect(planRequestSchema.safeParse({ ...commitment, adaptive: true, preview }).success).toBe(true);
    expect(planRequestSchema.safeParse({ ...commitment, adaptive: true, answers: answers.slice(0, 3) }).success).toBe(false);
    expect(planRequestSchema.safeParse(commitment).success).toBe(false);
    expect(planRequestSchema.safeParse({ ...commitment, adaptive: true, preview: { ...preview, direction: 'x'.repeat(121) } }).success).toBe(false);
    expect(planRequestSchema.safeParse({ ...commitment, answers: [...answers, ...answers, ...answers.slice(0, 2)], preview }).success).toBe(false);
  });

  it('only accepts a lookup phrase that can be searched and appears in the accepted first move', () => {
    const requestId = 'e2bcdaf0-a8a5-492a-96aa-b89585db814f';
    const answers = Array.from({ length: 4 }, (_, index) => ({ question: `Question ${index + 1}?`, answer: `Choice ${index + 1}` }));
    const request = { answers, minutesPerWeek: 30, startDate: '2026-12-03', requestId, adaptive: true };
    const preview = {
      direction: 'Get into the habit of reading after dinner.',
      firstMove: 'Find a sample of “All Systems Red” by Martha Wells.',
      reason: 'You like short, wry science fiction.',
      startWith: 'lookup',
      lookupTitle: 'All Systems Red by Martha Wells',
    };
    expect(planRequestSchema.parse({ ...request, preview })).toMatchObject({ preview });
    expect(planRequestSchema.safeParse({ ...request, preview: { ...preview, startWith: 'practice' } }).success).toBe(false);
    expect(planRequestSchema.safeParse({ ...request, preview: { ...preview, startWith: 'setup' } }).success).toBe(false);
    expect(planRequestSchema.safeParse({ ...request, preview: { ...preview, lookupTitle: 'Another novella' } }).success).toBe(false);
    expect(planRequestSchema.safeParse({
      ...request, preview: { ...preview, firstMove: 'Visit https://example.com.', lookupTitle: 'https://example.com' },
    }).success).toBe(false);
  });

  it('accepts a specific goal up front and short written details in later questions', () => {
    const requestId = 'e2bcdaf0-a8a5-492a-96aa-b89585db814f';
    const turns = Array.from({ length: 10 }, (_, index) => ({
      question: `Question ${index + 1}?`,
      answer: `Choice ${index + 1}`,
    }));
    const written = { source: 'written' };
    const answers = turns.map((turn, index) => {
      if (index === 0) return { ...turn, ...written, answer: 'Learn to mend a hole in my favorite sweater.' };
      if (index === 1) return { ...turn, ...written, answer: 'I want to read a chapter before dinner.' };
      if (index === 5) return { ...turn, ...written, answer: 'Tea' };
      if (index === 8) return { ...turn, ...written, answer: 'x'.repeat(240) };
      return turn;
    });

    expect(nextQuestionRequestSchema.parse({ answers: answers.slice(0, 9), requestId }).answers).toEqual(answers.slice(0, 9));
    expect(planRequestSchema.parse({
      answers, minutesPerWeek: 30, startDate: '2026-12-03', requestId,
    })).toMatchObject({ answers });
  });

  it.each([
    { index: 2, answer: 'Read in the evening.' },
    { index: 1, answer: '  ok  ' },
    { index: 5, answer: 'x'.repeat(241) },
    { index: 8, answer: 'After dinner.\nBefore bed.' },
  ])('rejects a misplaced or invalid written answer at index $index', ({ index, answer }) => {
    const requestId = 'e2bcdaf0-a8a5-492a-96aa-b89585db814f';
    const answers = Array.from({ length: 10 }, (_, i) => ({
      question: `Question ${i + 1}?`,
      ...(i === index ? { answer, source: 'written' } : { answer: 'Evenings' }),
    }));
    expect(nextQuestionRequestSchema.safeParse({ answers: answers.slice(0, 9), requestId }).success).toBe(false);
    expect(planRequestSchema.safeParse({
      answers, minutesPerWeek: 30, startDate: '2026-12-03', requestId,
    }).success).toBe(false);
  });

  it('rejects time overcommitment and invalid milestone order', () => {
    expect(validatePlan(plan, 30)).toEqual(plan);
    expect(() => validatePlan(plan, 29)).toThrow('First week exceeds');
    expect(() => validatePlan({ ...plan, weeklyRoutine: [{ action: 'Read', frequency: 'Often', minutesPerWeek: 31 }] }, 30)).toThrow('Routine exceeds');
    expect(() => validatePlan({ ...plan, milestones: [...plan.milestones].reverse() }, 30)).toThrow('Invalid milestones');
  });

  it('keeps normal first-week actions when a fallback was also listed', () => {
    const first = plan.firstWeek[2];
    const result = validatePlan({
      ...plan,
      firstWeek: [
        first,
        { kind: 'practice', title: 'Use the tired-night version', detail: 'Read one page.', minutes: 30 },
        { kind: 'practice', title: 'Read one page', detail: 'When I’m too tired for a chapter, read one page.', minutes: 5 },
      ],
    }, 30);
    expect(result.firstWeek).toEqual([first]);
    expect(result.minimumVersion).toBe(plan.minimumVersion);
  });

  it('requires a concrete maintenance block on newly generated plans', () => {
    const { maintenance, ...withoutMaintenance } = plan;
    expect(() => validatePlan(withoutMaintenance, 30)).toThrow();
    expect(() => validatePlan({ ...plan, maintenance: { ...maintenance, adjust: ' ' } }, 30)).toThrow();
    expect(validatePlan(plan, 30).maintenance).toEqual(maintenance);
  });

  it('allows an open resource query and requires two practical tips on newly generated plans', () => {
    const resourceBrief = {
      title: 'Find a repair kit', purpose: 'Find the two supplies you need to make the first repair.',
      query: 'buy darning needle and wool for knit repairs', scope: 'anywhere', actionIndex: 0,
    };
    expect(validatePlan({ ...plan, resourceBrief }, 30).resourceBrief).toEqual(resourceBrief);
    expect(() => validatePlan({ ...plan, resourceBrief: { ...resourceBrief, query: 'https://example.com' } }, 30)).toThrow();
    expect(() => validatePlan({ ...plan, practiceGuide: plan.practiceGuide.slice(0, 1) }, 30)).toThrow();
  });

  it('requires an acquisition lookup to target the right action after fallback cleanup', () => {
    const purchase = { kind: 'acquire', title: 'Find a short mystery', detail: 'Choose a paperback under $15.', minutes: 5 };
    const firstWeek = [
      { kind: 'practice', title: 'Use the fallback', detail: 'Read one page.', minutes: 5 },
      purchase,
      plan.firstWeek[2],
    ];
    const resourceBrief = {
      title: 'Find a paperback mystery', purpose: 'Choose a short book you want to start.',
      query: 'short cozy mystery paperback under 15', scope: 'anywhere', actionIndex: 1,
    };
    expect(() => validatePlan({ ...plan, firstWeek }, 30)).toThrow('Missing or mismatched resource brief');
    expect(() => validatePlan({ ...plan, firstWeek, resourceBrief: { ...resourceBrief, actionIndex: 2 } }, 30))
      .toThrow('Missing or mismatched resource brief');
    expect(validatePlan({ ...plan, firstWeek, resourceBrief }, 30).resourceBrief?.actionIndex).toBe(0);
  });

  it('limits telemetry to fixed events and campaigns', () => {
    expect(eventSchema.safeParse({ event: 'start', campaign: 'linkedin-launch' }).success).toBe(true);
    expect(eventSchema.safeParse({ event: 'arbitrary-user-text' }).success).toBe(false);
    expect(eventSchema.safeParse({ event: 'start', campaign: 'private-answer' }).success).toBe(false);
    expect(eventSchema.safeParse({ event: 'start', goal: 'private-answer' }).success).toBe(false);
  });
});

describe('HTTP boundary', () => {
  it('requires an explicit production storage directory instead of silently resetting ephemeral counters', () => {
    vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('DATA_DIR', undefined);
    expect(() => getStore()).toThrow('temporarily unavailable');
  });

  it('signs the browser identity and replaces tampered cookies', () => {
    configureStore();
    const first = createContext(new Request('http://localhost:3007/api/events')); stores.add(first.store);
    expect(first.cookie).toContain('HttpOnly; SameSite=Lax');
    const cookie = first.cookie!.split(';')[0];
    const valid = createContext(new Request('http://localhost:3007/api/events', { headers: { cookie } }));
    expect(valid.browser).toBe(first.browser); expect(valid.cookie).toBeUndefined();
    const tampered = createContext(new Request('http://localhost:3007/api/events', { headers: { cookie: `${cookie.slice(0, -1)}z` } }));
    expect(tampered.browser).not.toBe(first.browser); expect(tampered.cookie).toBeDefined();
  });

  it('trusts only Render forwarding, preferring its overwritten Cloudflare client address', () => {
    configureStore(); vi.stubEnv('RENDER', 'true');
    const context = createContext(new Request('http://localhost:3007/api/events', { headers: { 'cf-connecting-ip': '198.51.100.20', 'x-forwarded-for': '203.0.113.5, 198.51.100.10' } })); stores.add(context.store);
    expect(context.ip).toBe(context.hash('ip:198.51.100.20')); expect(context.ip).not.toContain('198.51.100.20');
    const fallback = createContext(new Request('http://localhost:3007/api/events', { headers: { 'x-forwarded-for': '203.0.113.5, 198.51.100.10' } }));
    expect(fallback.ip).toBe(context.hash('ip:198.51.100.10'));
    vi.stubEnv('RENDER', 'false');
    const untrusted = createContext(new Request('http://localhost:3007/api/events', { headers: { 'x-forwarded-for': '203.0.113.5' } }));
    expect(untrusted.ip).toBe(context.hash('ip:unavailable'));
  });

  it('enforces same-origin JSON and rejects missing or cross-site origins', () => {
    vi.stubEnv('APP_ORIGIN', 'https://resolutionpal.com');
    const request = (headers: Record<string, string>) => new Request('https://resolutionpal.com/api/plan', { method: 'POST', headers });
    expect(() => checkOrigin(request({ origin: 'https://resolutionpal.com', 'content-type': 'application/json' }))).not.toThrow();
    expect(() => checkOrigin(request({ origin: 'https://elsewhere.example', 'content-type': 'application/json' }))).toThrow();
    expect(() => checkOrigin(request({ 'content-type': 'application/json' }))).toThrow();
    expect(() => checkOrigin(request({ origin: 'https://resolutionpal.com', 'content-type': 'text/plain' }))).toThrow();
  });

  it('checks actual body bytes even without Content-Length', async () => {
    const request = new Request('http://localhost:3007/api/events', { method: 'POST', body: JSON.stringify({ event: 'start', extra: 'x'.repeat(2000) }) });
    await expect(readJson(request, eventSchema, 1024)).rejects.toMatchObject({ code: 'REQUEST_TOO_LARGE', status: 413 });
  });

  it('does not expose internal errors or personal content', async () => {
    const response = apiError(new Error('Secret API key and private user answer'));
    const body = await response.text();
    expect(response.status).toBe(503);
    expect(body).not.toContain('Secret');
    expect(body).not.toContain('private user answer');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
