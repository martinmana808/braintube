import http from 'node:http';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPageFetcher, parseHtmlMeta } from '../netlify/lib/page.js';

describe('parseHtmlMeta', () => {
  const html = `<!doctype html><html><head>
    <title>Fallback &amp; title</title>
    <meta content="The OG title" property="og:title">
    <meta property='og:description' content='A &quot;quoted&quot; description'>
    <meta name="description" content="plain description">
    <meta property="og:image" content="/img/cover.jpg">
    <meta property="og:site_name" content="Example Site">
    <meta property="og:url" content="https://example.com/canonical-og">
    <link rel="canonical" href="https://example.com/canonical">
    <link rel="shortcut icon" href="/favicon.png">
  </head><body></body></html>`;

  it('reads Open Graph tags in any attribute order and resolves relative URLs', () => {
    const meta = parseHtmlMeta(html, 'https://example.com/articles/1');
    expect(meta.title).toBe('The OG title');
    expect(meta.description).toBe('A "quoted" description');
    expect(meta.image).toBe('https://example.com/img/cover.jpg');
    expect(meta.siteName).toBe('Example Site');
    expect(meta.favicon).toBe('https://example.com/favicon.png');
    expect(meta.canonicalUrl).toBe('https://example.com/canonical');
    expect(meta.ogUrl).toBe('https://example.com/canonical-og');
  });

  it('falls back to <title>, meta description, host and /favicon.ico', () => {
    const meta = parseHtmlMeta(
      '<html><head><title> Just &#8220;a&#8221; title </title><meta name="description" content="desc"></head></html>',
      'https://www.blog.test/post',
    );
    expect(meta.title).toBe('Just “a” title');
    expect(meta.description).toBe('desc');
    expect(meta.siteName).toBe('blog.test');
    expect(meta.favicon).toBe('https://www.blog.test/favicon.ico');
    expect(meta.image).toBeUndefined();
  });

  it('ignores non-http image URLs', () => {
    const meta = parseHtmlMeta('<meta property="og:image" content="javascript:alert(1)">', 'https://a.test/');
    expect(meta.image).toBeUndefined();
  });
});

describe('createPageFetcher', () => {
  let server;
  let base;
  let hits = 0;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      hits += 1;
      if (req.url === '/page') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end('<html><head><meta property="og:title" content="Local page"><meta property="og:image" content="/a.png"></head></html>');
      } else if (req.url === '/gzip') {
        res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
        res.end(zlib.gzipSync('<title>Compressed</title>'));
      } else if (req.url.startsWith('/redirect/')) {
        const n = Number(req.url.split('/')[2]);
        res.writeHead(302, { location: n > 0 ? `/redirect/${n - 1}` : '/page' });
        res.end();
      } else if (req.url === '/to-private') {
        res.writeHead(302, { location: 'http://10.0.0.1/secret' });
        res.end();
      } else if (req.url === '/to-metadata-name') {
        res.writeHead(302, { location: 'http://metadata.example.com/latest/' });
        res.end();
      } else if (req.url === '/big') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.write('<html><head><title>Big</title></head><body>');
        for (let i = 0; i < 300; i += 1) res.write('x'.repeat(10_000));
        res.end('</body></html>');
      } else if (req.url === '/slow') {
        setTimeout(() => {
          res.writeHead(200, { 'content-type': 'text/html' });
          res.end('<title>Slow</title>');
        }, 1500);
      } else if (req.url === '/image') {
        res.writeHead(200, { 'content-type': 'image/png' });
        res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      } else {
        res.writeHead(404, { 'content-type': 'text/html' });
        res.end('<title>Not found</title>');
      }
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(() => new Promise((resolve) => server.close(resolve)));

  it('blocks private addresses by default (IP literal)', async () => {
    const before = hits;
    const fetchPage = createPageFetcher();
    const result = await fetchPage(`${base}/page`);
    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(true);
    expect(result.title).toBe('127.0.0.1');
    expect(hits).toBe(before);
  });

  it('blocks hostnames that resolve to private addresses', async () => {
    const fakeLookup = (_host, _opts, cb) => cb(null, [{ address: '10.0.0.5', family: 4 }]);
    const fetchPage = createPageFetcher({ lookup: fakeLookup });
    const result = await fetchPage('http://intranet.example.com/');
    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(true);
    expect(result.title).toBe('intranet.example.com');
  });

  it('blocks localhost names and non-http schemes', async () => {
    const fetchPage = createPageFetcher();
    expect((await fetchPage('http://localhost/x')).blocked).toBe(true);
    expect((await fetchPage('file:///etc/passwd')).ok).toBe(false);
    expect((await fetchPage('http://user:pass@example.com/')).blocked).toBe(true);
  });

  it('fetches and parses a page (allowPrivate for the local test server)', async () => {
    const fetchPage = createPageFetcher({ allowPrivate: true });
    const result = await fetchPage(`${base}/page`);
    expect(result.ok).toBe(true);
    expect(result.title).toBe('Local page');
    expect(result.image).toBe(`${base}/a.png`);
  });

  it('decompresses gzip bodies', async () => {
    const fetchPage = createPageFetcher({ allowPrivate: true });
    expect((await fetchPage(`${base}/gzip`)).title).toBe('Compressed');
  });

  it('follows up to 3 redirects and stops after that', async () => {
    const fetchPage = createPageFetcher({ allowPrivate: true });
    const ok = await fetchPage(`${base}/redirect/2`);
    expect(ok.ok).toBe(true);
    expect(ok.url).toBe(`${base}/page`);

    const tooMany = await fetchPage(`${base}/redirect/5`);
    expect(tooMany.ok).toBe(false);
    expect(tooMany.error).toMatch(/redirect/i);
  });

  it('re-checks every redirect hop against the private-address block', async () => {
    // Only the local test server is allowed; the hop it redirects to is not.
    const onlyTestServer = (ip) => ip === '127.0.0.1';
    const toIp = createPageFetcher({ isAllowedAddress: onlyTestServer });
    const literal = await toIp(`${base}/to-private`);
    expect(literal.ok).toBe(false);
    expect(literal.blocked).toBe(true);

    const fakeLookup = (host, opts, cb) =>
      cb(null, [{ address: host === 'metadata.example.com' ? '169.254.169.254' : '127.0.0.1', family: 4 }]);
    const toName = createPageFetcher({ isAllowedAddress: onlyTestServer, lookup: fakeLookup });
    const named = await toName(`http://start.example.com:${server.address().port}/to-metadata-name`);
    expect(named.ok).toBe(false);
    expect(named.blocked).toBe(true);
  });

  it('caps the body size and still parses the head', async () => {
    const fetchPage = createPageFetcher({ allowPrivate: true, maxBytes: 50_000 });
    const result = await fetchPage(`${base}/big`);
    expect(result.title).toBe('Big');
  });

  it('times out', async () => {
    const fetchPage = createPageFetcher({ allowPrivate: true });
    const result = await fetchPage(`${base}/slow`, { timeoutMs: 200 });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/timed out/i);
    expect(result.title).toBe('127.0.0.1');
  });

  it('uses the URL itself as the image for image responses', async () => {
    const fetchPage = createPageFetcher({ allowPrivate: true });
    const result = await fetchPage(`${base}/image`);
    expect(result.image).toBe(`${base}/image`);
  });
});
