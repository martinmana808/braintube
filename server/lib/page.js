// Safe server-side page fetch + Open Graph parsing.
//
// SSRF protection:
//   * http/https only, no credentials in the URL
//   * every hostname is resolved and EVERY address must be public; the socket
//     connects to the validated address (custom `lookup`), so DNS rebinding
//     between "check" and "connect" is not possible
//   * IP-literal hosts are checked directly
//   * redirects are followed manually (max 3) and re-checked on every hop
//   * 8 s overall timeout, ~2 MB body cap (after decompression)

import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import { isIpLiteral, isPublicIp } from './ip.js';

export const USER_AGENT = 'BrainTubeBot/1.0 (+https://github.com/martinmana808/BrainTube)';
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 3;

export class BlockedUrlError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BlockedUrlError';
    this.code = 'EBLOCKED';
  }
}

const makeSafeLookup = (isAllowed, lookupImpl) => (hostname, options, callback) => {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  const opts = typeof options === 'number' ? { family: options } : options || {};
  lookupImpl(hostname, { ...opts, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: opts.family || 4 }];
    if (list.length === 0) return callback(new Error(`No addresses for ${hostname}`));
    const blocked = list.find((entry) => !isAllowed(entry.address));
    if (blocked) return callback(new BlockedUrlError(`Blocked non-public address for ${hostname}`));
    if (opts.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
};

const assertFetchable = (target, allowPrivate, isAllowed) => {
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new BlockedUrlError('Only http and https links can be fetched');
  }
  if (target.username || target.password) {
    throw new BlockedUrlError('Links with credentials are not fetched');
  }
  const host = target.hostname.replace(/^\[|\]$/g, '');
  if (!host) throw new BlockedUrlError('Missing host');
  if (!allowPrivate && (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal'))) {
    throw new BlockedUrlError('Local hosts are not fetched');
  }
  if (isIpLiteral(host) && !isAllowed(host)) {
    throw new BlockedUrlError('Private addresses are not fetched');
  }
};

const requestOnce = (target, { lookup, signal, maxBytes, headers }) =>
  new Promise((resolve, reject) => {
    const transport = target.protocol === 'https:' ? https : http;
    const req = transport.request(target, { method: 'GET', headers, lookup, signal }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy(); // never read a redirect's body: it can be endless
        resolve({ status, headers: res.headers, body: Buffer.alloc(0), location: res.headers.location });
        return;
      }

      let stream = res;
      const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
      if (encoding === 'gzip' || encoding === 'x-gzip') stream = res.pipe(zlib.createGunzip());
      else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
      else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());

      const chunks = [];
      let size = 0;
      let settled = false;
      const finish = (truncated) => {
        if (settled) return;
        settled = true;
        resolve({ status, headers: res.headers, body: Buffer.concat(chunks), truncated });
      };
      const fail = (error) => {
        if (settled) return;
        if (chunks.length) finish(true);
        else {
          settled = true;
          reject(error);
        }
      };

      stream.on('data', (chunk) => {
        if (settled) return;
        const room = maxBytes - size;
        chunks.push(chunk.length > room ? chunk.subarray(0, room) : chunk);
        size += Math.min(chunk.length, room);
        if (size >= maxBytes) {
          finish(true);
          res.destroy();
          if (stream !== res) stream.destroy(); // stop decompressing too (compression bombs)
        }
      });
      stream.on('end', () => finish(false));
      stream.on('error', fail);
      res.on('error', fail);
      res.on('aborted', () => fail(new Error('Response aborted')));
    });
    req.on('error', reject);
    req.end();
  });

const charsetOf = (contentType, body) => {
  const fromHeader = /charset=["']?([\w-]+)/i.exec(contentType || '');
  if (fromHeader) return fromHeader[1].toLowerCase();
  const head = body.subarray(0, 4096).toString('latin1');
  const fromMeta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head);
  return fromMeta ? fromMeta[1].toLowerCase() : 'utf-8';
};

const decodeBody = (body, charset) => {
  try {
    return new TextDecoder(charset, { fatal: false }).decode(body);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(body);
  }
};

// ---------------------------------------------------------------------------
// HTML meta parsing
// ---------------------------------------------------------------------------

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—',
  ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©', reg: '®', trade: '™',
  laquo: '«', raquo: '»', middot: '·', bull: '•',
};

export const decodeEntities = (text) =>
  String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity) => {
    if (entity[0] === '#') {
      const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      try {
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      } catch {
        return whole;
      }
    }
    const named = NAMED_ENTITIES[entity.toLowerCase()];
    return named === undefined ? whole : named;
  });

// An attribute name starts after whitespace, a quote or '/' and is capped at 64
// characters. Without both, a long run of letters with no '=' (hostile pages)
// is retried from every letter, which is quadratic.
const ATTR_RE = /(?<=[\s"'/])([a-zA-Z_:][-a-zA-Z0-9_:.]{0,63})\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;

// Parsing is bounded to the body cap. The tag scanner below is linear, so this
// stays fast on any input.
export const MAX_PARSE_CHARS = 2 * 1024 * 1024;
const MAX_TAG_CHARS = 16 * 1024;

/**
 * Lowercases A-Z only. String#toLowerCase can change the length (Turkish 'İ'
 * becomes two characters), which would shift every position found in the
 * lowercased copy against the original text.
 */
const asciiLower = (text) => text.replace(/[A-Z]+/g, (run) => run.toLowerCase());

/**
 * Every `<name ...>` start tag, in one linear pass (regexes like /<meta[^>]*>/
 * rescan to the end of the text for each unclosed tag, which is quadratic).
 */
function startTags(html, lower, name) {
  const open = `<${name}`;
  const tags = [];
  let from = 0;
  for (;;) {
    const start = lower.indexOf(open, from);
    if (start === -1) break;
    const next = lower[start + open.length];
    if (next !== undefined && !/[\s/>]/.test(next)) {
      from = start + open.length;
      continue;
    }
    const end = lower.indexOf('>', start);
    if (end === -1) break; // unclosed tag: nothing usable after it
    if (end - start <= MAX_TAG_CHARS) tags.push({ tag: html.slice(start, end + 1), end: end + 1 });
    from = end + 1;
  }
  return tags;
}

/** Text of the first <title>, found without backtracking. */
function titleText(html, lower) {
  const [first] = startTags(html, lower, 'title');
  if (!first) return undefined;
  const end = lower.indexOf('</title', first.end);
  return end === -1 ? undefined : html.slice(first.end, end);
}

const parseAttributes = (tag) => {
  const attrs = {};
  let match;
  ATTR_RE.lastIndex = 0;
  while ((match = ATTR_RE.exec(tag))) {
    const value = match[3] ?? match[4] ?? match[5] ?? '';
    attrs[match[1].toLowerCase()] = decodeEntities(value);
  }
  return attrs;
};

const clean = (value, max) => {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text) return undefined;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const resolveHttpUrl = (value, base) => {
  if (!value) return undefined;
  try {
    const resolved = new URL(value.trim(), base);
    return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.toString() : undefined;
  } catch {
    return undefined;
  }
};

const hostLabel = (urlString) => {
  try {
    return new URL(urlString).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
};

/**
 * Extracts title / description / image / site name / favicon / canonical URL
 * from an HTML document. Relative URLs are resolved against `baseUrl`.
 */
export function parseHtmlMeta(html, baseUrl) {
  const head = String(html).slice(0, MAX_PARSE_CHARS);
  const lower = asciiLower(head);
  const metas = {};
  for (const { tag } of startTags(head, lower, 'meta')) {
    const attrs = parseAttributes(tag);
    const key = (attrs.property || attrs.name || attrs.itemprop || '').toLowerCase();
    if (key && attrs.content !== undefined && metas[key] === undefined) metas[key] = attrs.content;
  }

  let favicon;
  let canonicalUrl;
  for (const { tag } of startTags(head, lower, 'link')) {
    const attrs = parseAttributes(tag);
    const rel = (attrs.rel || '').toLowerCase().split(/\s+/);
    if (!canonicalUrl && rel.includes('canonical')) canonicalUrl = resolveHttpUrl(attrs.href, baseUrl);
    if (!favicon && rel.includes('icon')) favicon = resolveHttpUrl(attrs.href, baseUrl);
    if (!favicon && rel.includes('apple-touch-icon')) favicon = resolveHttpUrl(attrs.href, baseUrl);
  }

  const rawTitle = titleText(head, lower);
  const host = hostLabel(baseUrl);
  let origin;
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    origin = undefined;
  }

  return {
    title: clean(metas['og:title'] || metas['twitter:title'] || (rawTitle !== undefined ? decodeEntities(rawTitle) : undefined), 300),
    description: clean(metas['og:description'] || metas['twitter:description'] || metas.description, 1000),
    image: resolveHttpUrl(
      metas['og:image:secure_url'] || metas['og:image'] || metas['og:image:url'] || metas['twitter:image'] || metas['twitter:image:src'],
      baseUrl,
    ),
    siteName: clean(metas['og:site_name'] || metas['application-name'], 120) || host,
    favicon: favicon || (origin ? `${origin}/favicon.ico` : undefined),
    canonicalUrl,
    ogUrl: resolveHttpUrl(metas['og:url'], baseUrl),
    metas,
  };
}

// ---------------------------------------------------------------------------
// Fetcher
// ---------------------------------------------------------------------------

/**
 * createPageFetcher(options) -> fetchPage(url, { timeoutMs }) -> Promise<{
 *   ok, url (final), status, contentType, title, description, image,
 *   siteName, favicon, canonicalUrl, ogUrl, error?
 * }>
 * Never throws: on any failure it returns ok:false with the hostname as title.
 * `allowPrivate` / `isAllowedAddress` exist only for tests against a local server.
 */
export function createPageFetcher({
  allowPrivate = false,
  userAgent = USER_AGENT,
  maxBytes = DEFAULT_MAX_BYTES,
  maxRedirects = DEFAULT_MAX_REDIRECTS,
  timeoutMs: defaultTimeoutMs = DEFAULT_TIMEOUT_MS,
  lookup = dns.lookup,
  isAllowedAddress = isPublicIp,
} = {}) {
  const isAllowed = allowPrivate ? () => true : isAllowedAddress;
  const safeLookup = makeSafeLookup(isAllowed, lookup);

  return async function fetchPage(url, { timeoutMs = defaultTimeoutMs } = {}) {
    const fallback = (error, extra = {}) => ({
      ok: false,
      url,
      title: hostLabel(url),
      siteName: hostLabel(url),
      error: error?.message || String(error),
      blocked: error instanceof BlockedUrlError,
      ...extra,
    });

    let target;
    try {
      target = new URL(url);
    } catch {
      return fallback(new Error('Invalid URL'));
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Timed out')), Math.max(1, timeoutMs));
    const headers = {
      'User-Agent': userAgent,
      Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      'Accept-Language': 'en-US,en;q=0.8,es;q=0.6',
      'Accept-Encoding': 'gzip, deflate, br',
    };

    try {
      let response;
      for (let hop = 0; ; hop += 1) {
        assertFetchable(target, allowPrivate, isAllowed);
        response = await requestOnce(target, { lookup: safeLookup, signal: controller.signal, maxBytes, headers });
        if (!response.location) break;
        if (hop >= maxRedirects) throw new Error('Too many redirects');
        target = new URL(response.location, target);
      }

      const finalUrl = target.toString();
      const contentType = String(response.headers['content-type'] || '');
      const ok = response.status >= 200 && response.status < 400;

      if (/^image\//i.test(contentType)) {
        return { ok, url: finalUrl, status: response.status, contentType, title: hostLabel(finalUrl), siteName: hostLabel(finalUrl), image: finalUrl };
      }
      if (contentType && !/html|xml/i.test(contentType)) {
        return { ok, url: finalUrl, status: response.status, contentType, title: hostLabel(finalUrl), siteName: hostLabel(finalUrl) };
      }

      const html = decodeBody(response.body, charsetOf(contentType, response.body));
      const meta = parseHtmlMeta(html, finalUrl);
      return {
        ok,
        url: finalUrl,
        status: response.status,
        contentType,
        title: meta.title || hostLabel(finalUrl),
        description: meta.description,
        image: meta.image,
        siteName: meta.siteName,
        favicon: meta.favicon,
        canonicalUrl: meta.canonicalUrl,
        ogUrl: meta.ogUrl,
      };
    } catch (error) {
      const reason = controller.signal.aborted ? new Error('Timed out') : error;
      return fallback(reason);
    } finally {
      clearTimeout(timer);
    }
  };
}
