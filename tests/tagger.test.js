import { describe, expect, it, vi } from 'vitest';
import allowedTags from '../src/config/tags.json' with { type: 'json' };
import { createTagger, filterTags } from '../netlify/lib/tagger.js';

const LIST = ['AI', 'Programming', 'Science', 'Film & TV', 'Music'];

const groqReply = (content, { status = 200 } = {}) =>
  vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ choices: [{ message: { content } }], usage: { total_tokens: 50 } }),
  }));

describe('tags.json', () => {
  it('is a non-empty list of unique strings', () => {
    expect(Array.isArray(allowedTags)).toBe(true);
    expect(allowedTags.length).toBeGreaterThan(0);
    expect(allowedTags.every((tag) => typeof tag === 'string' && tag.trim() === tag && tag)).toBe(true);
    expect(new Set(allowedTags.map((t) => t.toLowerCase())).size).toBe(allowedTags.length);
  });
});

describe('filterTags', () => {
  it('keeps only allowed tags, canonical spelling, max 3, no duplicates', () => {
    expect(filterTags(['ai', '#Science', 'Cooking', 'AI', 'film & tv', 'Music'], LIST)).toEqual(['AI', 'Science', 'Film & TV']);
  });

  it('handles junk', () => {
    expect(filterTags('AI', LIST)).toEqual([]);
    expect(filterTags([1, null, {}, 'Programming'], LIST)).toEqual(['Programming']);
  });
});

describe('createTagger', () => {
  it('requires a tag list', () => {
    expect(() => createTagger({ apiKey: 'k', allowedTags: [] })).toThrow();
  });

  it('drops tags that are not on the closed list', async () => {
    const fetchImpl = groqReply(JSON.stringify({ tags: ['AI', 'Robots', 'Science', 'Space'] }));
    const tag = createTagger({ apiKey: 'k', allowedTags: LIST, fetchImpl, log: () => {} });
    expect(await tag({ title: 'Neural networks explained' })).toEqual({ tags: ['AI', 'Science'], status: 'done' });

    const [url, request] = fetchImpl.mock.calls[0];
    expect(url).toContain('api.groq.com');
    const body = JSON.parse(request.body);
    expect(body.model).toBe('llama-3.1-8b-instant');
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages[0].content).toContain('"Film & TV"');
    expect(request.headers.Authorization).toBe('Bearer k');
  });

  it('returns done with no tags when nothing fits', async () => {
    const tag = createTagger({ apiKey: 'k', allowedTags: LIST, fetchImpl: groqReply('{"tags": ["Gardening"]}'), log: () => {} });
    expect(await tag({ title: 'Roses' })).toEqual({ tags: [], status: 'done' });
  });

  it('marks rate limits and server errors as pending', async () => {
    const limited = createTagger({ apiKey: 'k', allowedTags: LIST, fetchImpl: groqReply('', { status: 429 }) });
    expect(await limited({ title: 'x' })).toMatchObject({ tags: [], status: 'pending', code: 'RATE_LIMIT' });
    const down = createTagger({ apiKey: 'k', allowedTags: LIST, fetchImpl: groqReply('', { status: 503 }) });
    expect((await down({ title: 'x' })).status).toBe('pending');
  });

  it('marks bad requests and invalid JSON as failed', async () => {
    const bad = createTagger({ apiKey: 'k', allowedTags: LIST, fetchImpl: groqReply('', { status: 400 }) });
    expect((await bad({ title: 'x' })).status).toBe('failed');
    const junk = createTagger({ apiKey: 'k', allowedTags: LIST, fetchImpl: groqReply('not json'), log: () => {} });
    expect((await junk({ title: 'x' })).status).toBe('failed');
  });

  it('is pending without an API key, without calling Groq', async () => {
    const fetchImpl = vi.fn();
    const tag = createTagger({ apiKey: '', allowedTags: LIST, fetchImpl });
    expect(await tag({ title: 'x' })).toMatchObject({ status: 'pending', code: 'NO_KEY' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('is pending on network errors and timeouts', async () => {
    const fetchImpl = vi.fn(async () => {
      const error = new Error('The operation was aborted due to timeout');
      error.name = 'TimeoutError';
      throw error;
    });
    const tag = createTagger({ apiKey: 'k', allowedTags: LIST, fetchImpl });
    expect(await tag({ title: 'x' }, { timeoutMs: 500 })).toMatchObject({ status: 'pending', error: 'Timed out' });
  });

  it('skips the call when there is no time left', async () => {
    const fetchImpl = vi.fn();
    const tag = createTagger({ apiKey: 'k', allowedTags: LIST, fetchImpl });
    expect((await tag({ title: 'x' }, { timeoutMs: 50 })).status).toBe('pending');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
