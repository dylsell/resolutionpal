import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { discover, exploreNext, type DiscoveryRequest } from '../lib/server/workshop';
import { QuotaStore } from '../lib/server/store';
import { first } from '../lib/workshop';
import { exploration, workshopQuestion } from '../lib/workshop-schema';

const create = vi.hoisted(() => vi.fn());
vi.mock('openai', () => ({
  default: class {
    static APIError = class extends Error {};
    responses = { create };
  },
}));

const focus = {
  kind: 'activity',
  subject: 'books',
  reason: 'Useful knowledge',
  role: null,
  application: null,
} as const;
const request: DiscoveryRequest = {
  requestId: crypto.randomUUID(),
  workshop: true,
  guided: true,
  ambitionFirst: true,
  answers: [
    { question: first.question, answer: 'Read or learn' },
    { question: 'What would you like that to turn into?', dimension: 'outcome', answer: 'Useful knowledge' },
    { question: 'What would you like to learn about?', dimension: 'outcome', answer: 'books' },
  ],
};
const question = {
  dimension: 'outcome',
  question: 'Which subject sounds most interesting?',
  options: ['How memory works', 'The history of music', 'Growing herbs'],
  style: 'choice',
  prop: 'book',
  art: [],
  hatIdea: null,
  reaction: 'Let’s find a page worth turning!',
  decision: 'Choose a reading topic.',
};
const year = {
  dimension: 'vision',
  question: 'Where could your reading take you this year?',
  reaction: 'Time to explore!',
  visions: ['A regular reading habit', 'A collection of essays to share', 'A book club with friends'].map(
    (title) => ({ title, kind: 'practice', prerequisite: 'resources' }),
  ),
};
const response = (next: unknown, subject: string | null) =>
  exploration.parse({ next, focus: { ...focus, subject }, learned: [] });
const send = (next: unknown, subject: string | null) =>
  create.mockResolvedValueOnce({
    status: 'completed',
    output_text: JSON.stringify(response(next, subject)),
    usage: { input_tokens: 100, output_tokens: 100 },
  });

describe('guided discovery repairs', () => {
  let store: QuotaStore;
  beforeEach(() => {
    vi.stubEnv('OPENAI_API_KEY', 'test-only');
    create.mockReset();
    store = new QuotaStore(':memory:', { dailyMicros: 500_000, monthlyMicros: 500_000 });
  });
  afterEach(() => {
    store.close();
    vi.unstubAllEnvs();
  });

  it.each(['books', 'an audiobook', 'watch videos', 'podcasts'])(
    'allows a fresh topic question after choosing %s, including in a resumed draft',
    (subject) => {
      const req = {
        ...request,
        answers: [...request.answers.slice(0, 2), { question: 'Which format?', answer: subject }],
        focus: { ...focus, subject },
      };
      expect(exploreNext(req, response(question, subject))).toMatchObject({
        question: { ...question, hatIdea: undefined, focus: { subject: null, reason: focus.reason } },
      });
      expect(() => exploreNext(req, response({ ...question, question: 'Which format?' }, null))).toThrow(
        'Repeated dimension',
      );
    },
  );

  it('still accepts a previously chosen vision without revisiting the subject', () => {
    const vision = year.visions[0];
    expect(
      workshopQuestion.safeParse({
        ...request,
        focus,
        answers: [...request.answers, { question: year.question, answer: vision.title, dimension: 'vision' }],
        minutesPerWeek: 30,
        vision,
      }).success,
    ).toBe(true);
  });

  it('requires an outcome question on the one retry after a premature vision', async () => {
    send(year, 'books');
    send(question, 'Useful knowledge');
    await expect(discover(request, store)).resolves.toMatchObject({
      question: { dimension: 'outcome', options: question.options, focus: { subject: null } },
    });
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1][0].text.format.schema.properties.next.properties.dimension.const).toBe(
      'outcome',
    );
  });

  it('requires a vision and retains the grounded subject after a redundant question', async () => {
    const subject = 'books about memory';
    const req = {
      ...request,
      answers: [...request.answers, { question: question.question, answer: subject }],
    };
    send(question, subject);
    send(year, null);
    await expect(discover(req, store)).resolves.toMatchObject({
      question: { dimension: 'vision', focus: { subject, reason: focus.reason } },
    });
    expect(create).toHaveBeenCalledTimes(2);
    const schema = create.mock.calls[1][0].text.format.schema;
    expect(schema.properties.next.properties.dimension.const).toBe('vision');
    expect(JSON.stringify(schema)).not.toContain(subject);
  });

  it('rejects a repeated outcome question even on retry and never requests a third response', async () => {
    send(year, 'books');
    send({ ...question, question: request.answers[2].question }, null);
    await expect(discover(request, store)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(create).toHaveBeenCalledTimes(2);
  });
});
