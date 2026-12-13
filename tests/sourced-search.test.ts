import type { Response, ResponseOutputText } from 'openai/resources/responses/responses';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuotaStore } from '../lib/server/store';
import { extractResources, findResources } from '../lib/server/sourced-search';

const { createResponse } = vi.hoisted(() => ({ createResponse: vi.fn() }));
vi.mock('openai', () => ({
  default: class MockOpenAI {
    static APIError = class extends Error {};
    responses = { create: createResponse };
  },
}));

type SearchResponse = Pick<Response, 'output' | 'status'>;
type Citation = Extract<ResponseOutputText['annotations'][number], { type: 'url_citation' }>;
const park = { title: 'Danehy Park', url: 'https://www.cambridgema.gov/parks/danehy' };
const book = { title: 'The Bee Balm Murders by Cynthia Riggs', url: 'https://www.cynthiariggs.com/bee' };

function citedResponse(results: Pick<Citation, 'title' | 'url'>[]): SearchResponse {
  const annotations: Citation[] = results.map(result => ({
    ...result, type: 'url_citation', start_index: 0, end_index: 20,
  }));
  return {
    status: 'completed',
    output: [
      { type: 'web_search_call', action: { type: 'search' }, status: 'completed', id: 'search' },
      {
        type: 'message', status: 'completed', id: 'answer', role: 'assistant',
        content: [{
          type: 'output_text',
          text: 'Invented answer and URL: https://unverified.example/incorrect',
          annotations,
        }],
      },
    ],
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  createResponse.mockReset();
});

describe('resource search', () => {
  it('displays exact source titles and links instead of model-written claims', () => {
    const response = citedResponse([
      park,
      { ...park, url: park.url + '?utm_source=openai' },
      book,
      { title: 'Third resource', url: 'https://www.cambridgema.gov/parks/common' },
    ]);
    expect(extractResources(response)).toEqual([
      { title: park.title, sourceUrl: park.url },
      { title: book.title, sourceUrl: book.url },
    ]);
  });

  it('keeps a single concrete option when the only other citation is the same listing', () => {
    const listing = {
      title: 'Beginner embroidery hoop kit',
      url: 'https://maker.example.com/products/embroidery-hoop?variant=botanical',
    };
    expect(extractResources(citedResponse([
      listing,
      { ...listing, url: listing.url + '&utm_source=openai#whats-included' },
    ]))).toEqual([{ title: listing.title, sourceUrl: listing.url }]);
  });

  it('pairs a concise source note with its own cited result', () => {
    const response = citedResponse([park, book]);
    const message = response.output[1];
    if (message.type !== 'message') throw new Error('Missing search result');
    const content = message.content[0];
    if (content.type !== 'output_text') throw new Error('Missing search text');
    const text = 'Fit: The city lists a paved loop. [park]\nFit: The publisher includes a sample chapter. [book]';
    content.text = text;
    content.annotations = content.annotations.map((citation, index) => ({
      ...citation, start_index: text.indexOf(index === 0 ? '[park]' : '[book]'),
    }));
    expect(extractResources(response)).toEqual([
      { title: park.title, sourceUrl: park.url, sourceNote: 'The city lists a paved loop.' },
      { title: book.title, sourceUrl: book.url, sourceNote: 'The publisher includes a sample chapter.' },
    ]);
  });

  it('requires a successful search and public HTTPS citations', () => {
    expect(extractResources(citedResponse([
      { title: 'Unsafe URL', url: 'javascript:alert(1)' },
      { title: 'Private host', url: 'https://127.0.0.1/place' },
    ]))).toEqual([]);
    const response = citedResponse([park]);
    response.output = response.output.slice(1);
    expect(extractResources(response)).toEqual([]);
  });

  it('shares only the public query and area and accounts for model tokens and search fees', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test');
    const store = new QuotaStore(':memory:', { dailyMicros: 1_000_000, monthlyMicros: 1_000_000 });
    try {
      createResponse.mockResolvedValue({
        ...citedResponse([park]),
        usage: { input_tokens: 1000, output_tokens: 100 },
        tool_usage: { web_search: { num_requests: 1 } },
      });
      const signal = new AbortController().signal;
      const input = { query: 'public parks with walking paths', area: 'Cambridge, Massachusetts' };
      await expect(findResources(input, store, signal)).resolves.toEqual([{ title: park.title, sourceUrl: park.url }]);
      expect(createResponse).toHaveBeenCalledWith(expect.objectContaining({
        input: JSON.stringify(input),
        tool_choice: 'auto',
        max_tool_calls: 1,
        store: false,
      }), { signal });
      expect(store.db.prepare('SELECT kind, amount_micros FROM reservations').get()).toEqual({
        kind: 'resource_lookup', amount_micros: 11_200,
      });
    } finally {
      store.close();
    }
  });

  it('retains a reservation after an uncertain upstream failure and serves an empty list', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test');
    const store = new QuotaStore(':memory:', { dailyMicros: 1_000_000, monthlyMicros: 1_000_000 });
    try {
      createResponse.mockRejectedValue(new Error('network issue'));
      await expect(findResources({ query: 'introduction to small loom weaving' }, store)).resolves.toEqual([]);
      const reservation = store.db.prepare('SELECT amount_micros, reconciled FROM reservations').get();
      expect(reservation?.reconciled).toBe(0);
      expect(reservation?.amount_micros).toBeGreaterThan(10_000);
    } finally {
      store.close();
    }
  });

  it('limits searches without using the daily plan request slots', () => {
    const store = new QuotaStore(':memory:', { dailyMicros: 1_000_000, monthlyMicros: 1_000_000 });
    try {
      const principal = { browser: 'browser', ip: 'ip' };
      const now = new Date('2026-12-04T12:00:00Z');
      for (let i = 0; i < 3; i++) store.beginRequest(`places-${i}`, 'resource_lookup', principal, now);
      expect(() => store.beginRequest('one-more-place', 'resource_lookup', principal, now)).toThrow('today’s limit');
      expect(() => store.beginRequest('plan', 'plan', principal, now)).not.toThrow();
    } finally {
      store.close();
    }
  });
});
