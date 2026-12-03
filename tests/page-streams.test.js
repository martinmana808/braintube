import http from 'node:http';
import zlib from 'node:zlib';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPageFetcher } from '../netlify/lib/page.js';

// A shared page is attacker-controlled: once the fetch has what it needs, it
// must stop reading (and decompressing), or the function keeps burning time
// and bandwidth after it has answered.

const BOMB = zlib.gzipSync(Buffer.alloc(64 * 1024 * 1024)); // ~64 KB that inflates to 64 MB
let server;
let base;
const endless = { bytes: 0, closed: false };

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/page') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<title>Landed</title>');
    } else if (req.url === '/redirect-endless-body') {
      // A redirect whose body never ends.
      res.writeHead(302, { location: '/page', 'content-type': 'text/plain' });
      const chunk = Buffer.alloc(64 * 1024, 120);
      const pump = () => {
        while (!res.destroyed && res.write(chunk)) endless.bytes += chunk.length;
      };
      res.on('drain', pump);
      res.on('close', () => {
        endless.closed = true;
      });
      pump();
    } else if (req.url === '/gzip-bomb') {
      res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
      res.end(BOMB);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));
afterEach(() => vi.restoreAllMocks());

describe('page fetch stops reading when it has enough', () => {
  it('does not drain the body of a redirect (it closes the connection)', async () => {
    const fetchPage = createPageFetcher({ allowPrivate: true });
    const result = await fetchPage(`${base}/redirect-endless-body`);
    expect(result.title).toBe('Landed');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(endless.closed).toBe(true);
    expect(endless.bytes).toBeLessThan(16 * 1024 * 1024);
  });

  it('stops decompressing once the size cap is reached', async () => {
    const created = [];
    const original = zlib.createGunzip;
    vi.spyOn(zlib, 'createGunzip').mockImplementation((...args) => {
      const stream = original(...args);
      created.push(stream);
      return stream;
    });
    const fetchPage = createPageFetcher({ allowPrivate: true, maxBytes: 50_000 });
    await fetchPage(`${base}/gzip-bomb`);
    expect(created).toHaveLength(1);
    expect(created[0].destroyed).toBe(true); // not still inflating 64 MB in the background
  });
});
