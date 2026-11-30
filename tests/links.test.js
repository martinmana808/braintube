import { describe, expect, it } from 'vitest';
import {
  actionsFor,
  classifyLink,
  cleanUrl,
  extractFirstUrl,
  labelToAction,
  normalizeUrl,
  optionsFor,
} from '../src/lib/links.js';

const WATCH = (id) => `https://www.youtube.com/watch?v=${id}`;

describe('extractFirstUrl', () => {
  it('returns a plain URL unchanged', () => {
    expect(extractFirstUrl('https://example.com/a')).toBe('https://example.com/a');
  });

  it('finds the URL inside Instagram-style share text', () => {
    const text = 'Check out this reel by @someone! https://www.instagram.com/reel/C3xYz12AbCd/?igsh=MWQ1ZGUxMzBkMA== #fun';
    expect(extractFirstUrl(text)).toBe('https://www.instagram.com/reel/C3xYz12AbCd/?igsh=MWQ1ZGUxMzBkMA==');
  });

  it('returns only the first of several URLs', () => {
    expect(extractFirstUrl('a https://one.com/x and https://two.com/y')).toBe('https://one.com/x');
  });

  it('trims trailing punctuation and unbalanced brackets', () => {
    expect(extractFirstUrl('Look (https://example.com/page).')).toBe('https://example.com/page');
    expect(extractFirstUrl('“https://example.com/q?a=1”,')).toBe('https://example.com/q?a=1');
    expect(extractFirstUrl('https://en.wikipedia.org/wiki/Bracket_(disambiguation)')).toBe(
      'https://en.wikipedia.org/wiki/Bracket_(disambiguation)',
    );
  });

  it('accepts bare youtube / instagram / www links', () => {
    expect(extractFirstUrl('youtu.be/dQw4w9WgXcQ')).toBe('https://youtu.be/dQw4w9WgXcQ');
    expect(extractFirstUrl('see www.example.org/article')).toBe('https://www.example.org/article');
  });

  it('returns null when there is no link', () => {
    expect(extractFirstUrl('just some words')).toBeNull();
    expect(extractFirstUrl('')).toBeNull();
    expect(extractFirstUrl(null)).toBeNull();
    expect(extractFirstUrl(42)).toBeNull();
  });
});

describe('classifyLink: YouTube videos', () => {
  const cases = [
    ['youtu.be with ?si=', 'https://youtu.be/dQw4w9WgXcQ?si=Ab12Cd34Ef56Gh78'],
    ['youtu.be with ?si= and t', 'https://youtu.be/dQw4w9WgXcQ?si=x&t=42'],
    ['watch?v=', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['watch with t and list', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s&list=PL123&index=2'],
    ['watch with feature + pp', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=shared&pp=ygUJcmljayByb2xs'],
    ['m.youtube.com', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=youtu.be'],
    ['music.youtube.com', 'https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc'],
    ['shorts', 'https://youtube.com/shorts/dQw4w9WgXcQ?si=abcdef'],
    ['live', 'https://www.youtube.com/live/dQw4w9WgXcQ?si=xyz'],
    ['embed', 'https://www.youtube.com/embed/dQw4w9WgXcQ?start=10'],
    ['nocookie embed', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['no scheme', 'youtube.com/watch?v=dQw4w9WgXcQ'],
    ['inside text', 'Watch this 👉 https://youtu.be/dQw4w9WgXcQ?si=abc it is great'],
  ];

  it.each(cases)('%s', (_name, input) => {
    const result = classifyLink(input);
    expect(result.kind).toBe('youtube_video');
    expect(result.videoId).toBe('dQw4w9WgXcQ');
    expect(result.normalizedUrl).toBe(WATCH('dQw4w9WgXcQ'));
    expect(result.url).not.toMatch(/[?&](si|feature|pp)=/);
  });

  it('parses start times', () => {
    expect(classifyLink('https://youtu.be/dQw4w9WgXcQ?t=42').startSeconds).toBe(42);
    expect(classifyLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s').startSeconds).toBe(90);
    expect(classifyLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1h2m3s').startSeconds).toBe(3723);
    expect(classifyLink('https://www.youtube.com/embed/dQw4w9WgXcQ?start=10').startSeconds).toBe(10);
    expect(classifyLink(WATCH('dQw4w9WgXcQ')).startSeconds).toBeUndefined();
  });

  it('keeps the time in url but not in normalizedUrl', () => {
    const result = classifyLink('https://youtu.be/dQw4w9WgXcQ?si=abc&t=42');
    expect(result.url).toBe('https://youtu.be/dQw4w9WgXcQ?t=42');
    expect(result.normalizedUrl).toBe(WATCH('dQw4w9WgXcQ'));
  });

  it('rejects malformed video ids', () => {
    expect(classifyLink('https://youtu.be/short').kind).toBe('invalid');
    expect(classifyLink('https://www.youtube.com/watch?v=bad').kind).toBe('invalid');
    expect(classifyLink('https://www.youtube.com/shorts/x').kind).toBe('invalid');
  });

  it('treats playlists and feature pages as web pages', () => {
    expect(classifyLink('https://www.youtube.com/playlist?list=PL123').kind).toBe('web');
    expect(classifyLink('https://www.youtube.com/feed/subscriptions').kind).toBe('web');
    expect(classifyLink('https://www.youtube.com/embed/videoseries?list=PL1').kind).toBe('web');
  });
});

describe('classifyLink: YouTube channels', () => {
  it('@handle', () => {
    expect(classifyLink('https://www.youtube.com/@Veritasium')).toEqual({
      kind: 'youtube_channel',
      url: 'https://www.youtube.com/@Veritasium',
      normalizedUrl: 'https://www.youtube.com/@veritasium',
      channelRef: { type: 'handle', value: 'Veritasium' },
    });
  });

  it('@handle/videos with ?si=', () => {
    const result = classifyLink('https://youtube.com/@veritasium/videos?si=abc');
    expect(result.kind).toBe('youtube_channel');
    expect(result.channelRef).toEqual({ type: 'handle', value: 'veritasium' });
    expect(result.normalizedUrl).toBe('https://www.youtube.com/@veritasium');
  });

  it('m.youtube.com/@handle', () => {
    expect(classifyLink('https://m.youtube.com/@mkbhd').channelRef).toEqual({ type: 'handle', value: 'mkbhd' });
  });

  it('/channel/UC…', () => {
    const result = classifyLink('https://www.youtube.com/channel/UCHnyfMqiRRG1u-2MsSQLbXA');
    expect(result.kind).toBe('youtube_channel');
    expect(result.channelRef).toEqual({ type: 'id', value: 'UCHnyfMqiRRG1u-2MsSQLbXA' });
    expect(result.normalizedUrl).toBe('https://www.youtube.com/channel/UCHnyfMqiRRG1u-2MsSQLbXA');
  });

  it('rejects a malformed channel id', () => {
    expect(classifyLink('https://www.youtube.com/channel/UCnope').kind).toBe('invalid');
  });

  it('/c/custom', () => {
    const result = classifyLink('https://www.youtube.com/c/Veritasium/featured');
    expect(result.channelRef).toEqual({ type: 'custom', value: 'Veritasium' });
    expect(result.normalizedUrl).toBe('https://www.youtube.com/c/veritasium');
  });

  it('/user/name', () => {
    const result = classifyLink('https://www.youtube.com/user/1veritasium');
    expect(result.channelRef).toEqual({ type: 'user', value: '1veritasium' });
  });

  it('legacy vanity URL', () => {
    expect(classifyLink('https://www.youtube.com/veritasium').channelRef).toEqual({ type: 'custom', value: 'veritasium' });
  });
});

describe('classifyLink: Instagram', () => {
  it('/p/ID with ?igsh=', () => {
    const result = classifyLink('https://www.instagram.com/p/C1a2B3c4D5e/?igsh=MTc4MmM1YmI2Ng==');
    expect(result).toMatchObject({
      kind: 'instagram_post',
      normalizedUrl: 'https://www.instagram.com/p/C1a2B3c4D5e/',
      postId: 'C1a2B3c4D5e',
      postType: 'p',
    });
    expect(result.url).toBe('https://www.instagram.com/p/C1a2B3c4D5e/');
  });

  it('/reel/ID with ?igsh= and utm_source', () => {
    const result = classifyLink('https://www.instagram.com/reel/C3xYz12AbCd/?utm_source=ig_web_copy_link&igsh=abc');
    expect(result.kind).toBe('instagram_post');
    expect(result.normalizedUrl).toBe('https://www.instagram.com/reel/C3xYz12AbCd/');
    expect(result.url).toBe('https://www.instagram.com/reel/C3xYz12AbCd/');
  });

  it('/reels/ID becomes /reel/ID', () => {
    expect(classifyLink('https://instagram.com/reels/C3xYz12AbCd').normalizedUrl).toBe(
      'https://www.instagram.com/reel/C3xYz12AbCd/',
    );
  });

  it('/tv/ID', () => {
    expect(classifyLink('https://www.instagram.com/tv/B8abcdEFGhi/').postType).toBe('tv');
  });

  it('/<username>/p/ID', () => {
    const result = classifyLink('https://www.instagram.com/natgeo/p/C1a2B3c4D5e/');
    expect(result.kind).toBe('instagram_post');
    expect(result.normalizedUrl).toBe('https://www.instagram.com/p/C1a2B3c4D5e/');
  });

  it('share text with a reel inside', () => {
    const text = 'Mirá este reel 😂 https://www.instagram.com/reel/C3xYz12AbCd/?igsh=MWQ1ZGUxMzBkMA==';
    expect(classifyLink(text).kind).toBe('instagram_post');
  });

  it('profile', () => {
    expect(classifyLink('https://www.instagram.com/natgeo/?hl=en')).toMatchObject({
      kind: 'instagram_profile',
      username: 'natgeo',
      normalizedUrl: 'https://www.instagram.com/natgeo/',
    });
    expect(classifyLink('https://instagram.com/natgeo/reels/').kind).toBe('instagram_profile');
  });

  it('reserved paths are web pages, not profiles', () => {
    expect(classifyLink('https://www.instagram.com/explore/').kind).toBe('web');
    expect(classifyLink('https://www.instagram.com/accounts/login/').kind).toBe('web');
    expect(classifyLink('https://www.instagram.com/stories/natgeo/1234567890/').kind).toBe('web');
    expect(classifyLink('https://www.instagram.com/reels/audio/1234567890/').kind).toBe('web');
  });
});

describe('classifyLink: web pages', () => {
  it('strips utm_* and other tracking params', () => {
    const result = classifyLink(
      'https://www.example.com/blog/post/?utm_source=newsletter&utm_medium=email&fbclid=abc&id=7#comments',
    );
    expect(result.kind).toBe('web');
    expect(result.url).toBe('https://www.example.com/blog/post/?id=7#comments');
    expect(result.normalizedUrl).toBe('https://example.com/blog/post?id=7');
  });

  it('normalizes host, scheme, trailing slash and param order', () => {
    expect(normalizeUrl('http://M.Example.com/a/b/?z=1&a=2')).toBe('https://example.com/a/b?a=2&z=1');
    expect(normalizeUrl('https://example.com/')).toBe('https://example.com');
  });

  it('drops text fragments from url', () => {
    expect(cleanUrl('https://example.com/page#:~:text=hello')).toBe('https://example.com/page');
  });

  it('keeps meaningful query params', () => {
    expect(classifyLink('https://news.ycombinator.com/item?id=123&ref=hn').normalizedUrl).toBe(
      'https://news.ycombinator.com/item?id=123',
    );
  });
});

describe('classifyLink: invalid input', () => {
  it.each([
    ['empty', ''],
    ['spaces', '   '],
    ['plain text', 'hello world'],
    ['ftp', 'ftp://example.com/file'],
    ['javascript', 'javascript:alert(1)'],
    ['localhost without a dot', 'http://localhost:3000/x'],
    ['not a string', undefined],
  ])('%s', (_name, input) => {
    const result = classifyLink(input);
    expect(result.kind).toBe('invalid');
    expect(result.normalizedUrl).toBeNull();
  });

  it('normalizeUrl returns null for invalid input', () => {
    expect(normalizeUrl('nope')).toBeNull();
  });
});

describe('options and actions', () => {
  it('lists options per kind', () => {
    expect(optionsFor('youtube_video')).toEqual(['Save video', 'Follow channel', 'Both']);
    expect(optionsFor('youtube_channel')).toEqual(['Follow channel']);
    expect(optionsFor('instagram_post')).toEqual(['Save post']);
    expect(optionsFor('web')).toEqual(['Save page']);
    expect(optionsFor('instagram_profile')).toEqual([]);
  });

  it('maps labels and action names', () => {
    expect(labelToAction('Save video')).toBe('save_item');
    expect(labelToAction('save PAGE')).toBe('save_item');
    expect(labelToAction(' Follow channel ')).toBe('follow_source');
    expect(labelToAction('Both')).toBe('both');
    expect(labelToAction('inspect')).toBe('inspect');
    expect(labelToAction('follow_source')).toBe('follow_source');
    expect(labelToAction('delete everything')).toBeNull();
    expect(labelToAction(undefined)).toBeNull();
  });

  it('allows the right actions per kind', () => {
    expect(actionsFor('youtube_video')).toEqual(['save_item', 'follow_source', 'both']);
    expect(actionsFor('web')).toEqual(['save_item']);
    expect(actionsFor('instagram_profile')).toEqual([]);
  });
});
