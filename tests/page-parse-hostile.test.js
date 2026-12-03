import { describe, expect, it } from 'vitest';
import { MAX_PARSE_CHARS, parseHtmlMeta } from '../netlify/lib/page.js';

// A shared page is attacker-controlled. The parser must stay fast on any input
// up to the 2 MB body cap, or the function times out and the Shortcut gets no
// answer. Before the fix, 80 KB of letters after "<meta " took about 12 s.
const MB2 = 2 * 1024 * 1024;
const HOSTILE = {
  'unclosed <meta followed by letters': `<meta ${'a'.repeat(MB2)}`,
  'closed <meta with an 80 KB attribute name': `<meta ${'a'.repeat(80_000)}>`,
  'many long attribute-name tags': `<meta a${'b'.repeat(15_000)}>`.repeat(140),
  'repeated unclosed <title>': '<title>'.repeat(MB2 / 7),
  'repeated unclosed <meta': '<meta'.repeat(MB2 / 5),
  'repeated unclosed <link': '<link '.repeat(MB2 / 6),
  'attribute with endless spaces before =': `<meta name${' '.repeat(MB2)}`,
};

describe('parseHtmlMeta on hostile pages', () => {
  for (const [name, html] of Object.entries(HOSTILE)) {
    it(`stays fast: ${name}`, () => {
      const started = performance.now();
      parseHtmlMeta(html, 'https://example.com/a');
      expect(performance.now() - started).toBeLessThan(500);
    });
  }
});

describe('parseHtmlMeta still reads normal pages', () => {
  it('reads metadata after a huge inline script in <head>, within the parse limit', () => {
    const html = `<html><head><script>${'x'.repeat(200_000)}</script><meta property="og:title" content="Late title"></head></html>`;
    expect(parseHtmlMeta(html, 'https://example.com/').title).toBe('Late title');
  });

  it('ignores anything past the parse limit', () => {
    const html = `<head>${' '.repeat(MAX_PARSE_CHARS)}<meta property="og:title" content="Too far"></head>`;
    expect(parseHtmlMeta(html, 'https://example.com/').title).toBeUndefined();
  });

  it('only parses <head>, so a <title> inside an SVG in the body does not win', () => {
    const html = '<html><head><meta name="x" content="y"></head><body><svg><title>Icon</title></svg></body></html>';
    expect(parseHtmlMeta(html, 'https://example.com/').title).toBeUndefined();
  });

  it('does not mistake <metadata> or <linkfoo> for <meta> / <link>', () => {
    const html = '<head><metadata content="nope" property="og:title"><linkfoo rel="icon" href="/bad.ico"><title>Real</title></head>';
    const meta = parseHtmlMeta(html, 'https://example.com/');
    expect(meta.title).toBe('Real');
    expect(meta.favicon).toBe('https://example.com/favicon.ico');
  });

  it('reads a title with attributes and entities', () => {
    expect(parseHtmlMeta('<head><title data-x="1">Tom &amp; Jerry</title></head>', 'https://e.com/').title).toBe('Tom & Jerry');
  });
});
