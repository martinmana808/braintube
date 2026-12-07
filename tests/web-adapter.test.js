import { describe, expect, it, vi } from 'vitest';
import { toWebHandler } from '../server/lib/web.js';
import { createShareHandler } from '../server/handlers/share.js';
import { TOKEN_A, createDeps } from './fakes.js';

describe('Vercel adapter', () => {
  it('passes method, lower-case headers and body to the handler, and returns its answer', async () => {
    const handler = vi.fn(async () => ({ statusCode: 201, headers: { 'X-Test': 'yes' }, body: '{"ok":true}' }));
    const res = await toWebHandler(handler)(
      new Request('https://bt.example/api/share?table=share_tokens', { method: 'post', headers: { Authorization: 'Bearer abc' }, body: '{"input":"x"}' }),
    );
    const event = handler.mock.calls[0][0];
    expect(event.httpMethod).toBe('POST');
    expect(event.queryStringParameters).toEqual({ table: 'share_tokens' });
    expect(event.headers.authorization).toBe('Bearer abc');
    expect(event.body).toBe('{"input":"x"}');
    expect(event.isBase64Encoded).toBe(false);
    expect(res.status).toBe(201);
    expect(res.headers.get('x-test')).toBe('yes');
    expect(await res.json()).toEqual({ ok: true });
  });

  it('sends no body for GET and copes with an empty answer', async () => {
    const handler = vi.fn(async () => ({ statusCode: 204, headers: {} }));
    const res = await toWebHandler(handler)(new Request('https://bt.example/api/share'));
    expect(handler.mock.calls[0][0].body).toBe('');
    expect(res.status).toBe(204);
  });

  it('runs the real share handler end to end', async () => {
    const deps = createDeps();
    const web = toWebHandler(createShareHandler(deps));
    const res = await web(
      new Request('https://bt.example/api/share', {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN_A}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: 'https://example.com/page', action: 'inspect' }),
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.type).toBe('web');

    const notAllowed = await web(new Request('https://bt.example/api/share'));
    expect(notAllowed.status).toBe(405);
  });
});
