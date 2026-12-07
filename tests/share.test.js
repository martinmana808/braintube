import { describe, expect, it, vi } from 'vitest';
import { createShareHandler } from '../server/handlers/share.js';
import {
  SESSION_A,
  TOKEN_A,
  TOKEN_B,
  TOKEN_REVOKED,
  USER_A,
  USER_B,
  call,
  createDeps,
  createFakeYouTube,
} from './fakes.js';

const VIDEO_URL = 'https://youtu.be/aircAruvnKk?si=Ab12Cd34';
const OTHER_VIDEO_URL = 'https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share';
const WEB_URL = 'https://www.example.com/rockets?utm_source=newsletter&utm_medium=email';
const IG_TEXT = 'Look at this https://www.instagram.com/reel/C3xYz12AbCd/?igsh=MWQ1ZGUxMzBkMA==';

const setup = (overrides) => {
  const deps = createDeps(overrides);
  return { deps, handler: createShareHandler(deps) };
};

describe('share: HTTP basics', () => {
  it('rejects GET with 405 and answers OPTIONS', async () => {
    const { handler } = setup();
    expect((await call(handler, { method: 'GET' })).status).toBe(405);
    const preflight = await handler({ httpMethod: 'OPTIONS', headers: {} });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['Access-Control-Allow-Headers']).toContain('authorization');
  });

  it('returns 500 with a clean message when the server is not configured', async () => {
    const handler = createShareHandler(() => {
      throw new Error('DATABASE_URL must be set');
    });
    const res = await call(handler, { body: { input: VIDEO_URL } });
    expect(res.status).toBe(500);
    expect(res.body.message).toBe('BrainTube server is not configured');
    expect(JSON.stringify(res.body)).not.toContain('DATABASE_URL');
  });
});

describe('share: authentication', () => {
  it('401 without a token', async () => {
    const { handler } = setup();
    const res = await call(handler, { token: null, body: { input: VIDEO_URL } });
    expect(res).toMatchObject({ status: 401, body: { ok: false, message: 'Invalid token' } });
  });

  it('401 for a malformed or unknown token', async () => {
    const { handler } = setup();
    expect((await call(handler, { token: 'bt_short', body: { input: VIDEO_URL } })).status).toBe(401);
    const unknown = await call(handler, { token: `bt_${'Z'.repeat(43)}`, body: { input: VIDEO_URL } });
    expect(unknown).toMatchObject({ status: 401, body: { message: 'Invalid token' } });
  });

  it('401 for a revoked token', async () => {
    const { handler } = setup();
    const res = await call(handler, { token: TOKEN_REVOKED, body: { input: VIDEO_URL } });
    expect(res).toMatchObject({ status: 401, body: { ok: false, message: 'This token was revoked' } });
  });

  it('429 when the token exceeds its rate limit', async () => {
    const { handler } = setup({ rateLimit: 2 });
    expect((await call(handler, { body: { input: VIDEO_URL } })).status).toBe(200);
    expect((await call(handler, { body: { input: VIDEO_URL } })).status).toBe(200);
    const limited = await call(handler, { body: { input: VIDEO_URL } });
    expect(limited.status).toBe(429);
    expect(limited.body.ok).toBe(false);
  });

  it('accepts the web app session cookie', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { token: SESSION_A, body: { input: VIDEO_URL, action: 'save_item' } });
    expect(res.status).toBe(200);
    expect(deps.db.state.saved[0].user_id).toBe(USER_A);
    expect(deps.tokens.consume).not.toHaveBeenCalled();
  });

  it('401 for a bearer that is not a share token, even with a session cookie', async () => {
    const { handler } = setup();
    expect((await call(handler, { token: 'not.a.jwt', body: { input: VIDEO_URL } })).status).toBe(401);
    const res = await handler({
      httpMethod: 'POST',
      headers: { authorization: 'Bearer not.a.jwt', cookie: `bt_session=${SESSION_A}` },
      body: JSON.stringify({ input: VIDEO_URL }),
    });
    expect(res.statusCode).toBe(401);
  });

  it('401 for an unknown session cookie', async () => {
    const { handler } = setup();
    const res = await handler({ httpMethod: 'POST', headers: { cookie: 'bt_session=forged' }, body: JSON.stringify({ input: VIDEO_URL }) });
    expect(res.statusCode).toBe(401);
  });
});

describe('share: input validation', () => {
  it('400 for a non-JSON body', async () => {
    const { handler } = setup();
    expect((await call(handler, { rawBody: 'input=hello' })).status).toBe(400);
  });

  it('400 for a missing input', async () => {
    const { handler } = setup();
    expect(await call(handler, { body: { action: 'inspect' } })).toMatchObject({
      status: 400,
      body: { ok: false, message: 'Missing input' },
    });
  });

  it('400 for text without a link', async () => {
    const { handler } = setup();
    expect((await call(handler, { body: { input: 'hello there', action: 'inspect' } })).status).toBe(400);
  });

  it('400 for an unknown action', async () => {
    const { handler } = setup();
    const res = await call(handler, { body: { input: VIDEO_URL, action: 'delete' } });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Unknown action/);
  });

  it('422 for an Instagram profile', async () => {
    const { handler } = setup();
    const res = await call(handler, { body: { input: 'https://www.instagram.com/natgeo/', action: 'inspect' } });
    expect(res).toMatchObject({ status: 422, body: { ok: false, message: "Instagram profiles can't be followed" } });
  });

  it('422 when the action does not fit the link type', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { body: { input: WEB_URL, action: 'follow_source' } });
    expect(res.status).toBe(422);
    expect(res.body.options).toEqual(['Save page']);
    expect(deps.db.state.saved).toHaveLength(0);
  });
});

describe('share: inspect (never writes)', () => {
  it('youtube video: three options, free title, no API units', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { body: { input: VIDEO_URL, action: 'inspect' } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      type: 'youtube_video',
      title: 'But what is a neural network?',
      options: ['Save video', 'Follow channel', 'Both'],
      alreadySaved: false,
    });
    expect(res.body.message).toBe('YouTube video: But what is a neural network?');
    expect(deps.youtube.units.count).toBe(0);
    expect(deps.db.state.saved).toHaveLength(0);
    expect(deps.db.state.meta).toHaveLength(0);
  });

  it('defaults to inspect when no action is given', async () => {
    const { handler } = setup();
    expect((await call(handler, { body: { input: VIDEO_URL } })).body.type).toBe('youtube_video');
  });

  it('youtube channel: only "Follow channel"', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { body: { input: 'https://www.youtube.com/@veritasium', action: 'inspect' } });
    expect(res.body).toMatchObject({ type: 'youtube_channel', options: ['Follow channel'] });
    expect(deps.youtube.units.count).toBe(0);
  });

  it('instagram post: only "Save post"', async () => {
    const { handler } = setup();
    const res = await call(handler, { body: { input: IG_TEXT, action: 'inspect' } });
    expect(res.body).toMatchObject({ type: 'instagram_post', options: ['Save post'], message: 'Instagram post' });
  });

  it('web page: only "Save page", does not fetch the page', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { body: { input: WEB_URL, action: 'inspect' } });
    expect(res.body).toMatchObject({ type: 'web', options: ['Save page'], alreadySaved: false });
    expect(deps.fetchPage).not.toHaveBeenCalled();
  });

  it('reports alreadySaved / alreadyFollowing after saving', async () => {
    const { handler } = setup();
    await call(handler, { body: { input: VIDEO_URL, action: 'both' } });
    const res = await call(handler, { body: { input: VIDEO_URL, action: 'inspect' } });
    expect(res.body).toMatchObject({ alreadySaved: true, alreadyFollowing: true });
    expect(res.body.message).toMatch(/^Already in BrainTube/);
  });
});

describe('share: save_item', () => {
  it('saves a YouTube video without following its channel', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { body: { input: VIDEO_URL, action: 'Save video' } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, status: 'saved', type: 'youtube_video', message: 'Saved: But what is a neural network?' });
    expect(res.body.item).toMatchObject({
      source_type: 'youtube',
      normalized_url: 'https://www.youtube.com/watch?v=aircAruvnKk',
      url: 'https://youtu.be/aircAruvnKk',
      video_id: 'aircAruvnKk',
      channel_id: 'UCYO_jab_esuFRV4b17AJtAw',
      channel_title: '3Blue1Brown',
      duration: 'PT18M40S',
      site_name: 'YouTube',
      tags: ['Science'],
      tags_status: 'done',
    });
    expect(deps.db.state.meta).toEqual([
      expect.objectContaining({ video_id: 'aircAruvnKk', user_id: USER_A, saved: true, seen: false, deleted: false }),
    ]);
    expect(deps.db.state.channels).toHaveLength(0);
    expect(deps.youtube.units.count).toBe(1);
  });

  it('does not duplicate: second save says "Already in BrainTube" and spends no units', async () => {
    const { handler, deps } = setup();
    await call(handler, { body: { input: VIDEO_URL, action: 'save_item' } });
    const again = await call(handler, { body: { input: 'https://www.youtube.com/watch?v=aircAruvnKk&t=30', action: 'save_item' } });
    expect(again.body).toMatchObject({ ok: true, status: 'duplicate', message: 'Already in BrainTube' });
    expect(deps.db.state.saved).toHaveLength(1);
    expect(deps.youtube.units.count).toBe(1);
  });

  it('writes a YouTube note to video_metadata.notes, appending on later saves', async () => {
    const { handler, deps } = setup();
    await call(handler, { body: { input: VIDEO_URL, action: 'save_item', note: 'Watch part 2' } });
    const again = await call(handler, { body: { input: VIDEO_URL, action: 'save_item', note: 'Great visuals' } });
    expect(again.body.message).toBe('Already in BrainTube (note added)');
    expect(deps.db.state.meta[0].notes).toBe('Watch part 2\nGreat visuals');
    expect(deps.db.state.saved[0].note).toBeNull();
  });

  it('backfills the metadata row for a video saved earlier in the app', async () => {
    const { handler, deps } = setup();
    deps.db.state.meta.push({ video_id: 'aircAruvnKk', user_id: USER_A, saved: true, seen: true, deleted: false, notes: 'old' });
    const res = await call(handler, { body: { input: VIDEO_URL, action: 'save_item' } });
    expect(res.body.status).toBe('duplicate');
    expect(deps.db.state.saved).toHaveLength(1);
    expect(deps.db.state.meta[0]).toMatchObject({ saved: true, seen: true, notes: 'old' });
  });

  it('re-saves a video that was in the bin', async () => {
    const { handler, deps } = setup();
    deps.db.state.meta.push({ video_id: 'aircAruvnKk', user_id: USER_A, saved: false, seen: false, deleted: true, notes: null });
    const res = await call(handler, { body: { input: VIDEO_URL, action: 'save_item' } });
    expect(res.body.status).toBe('saved');
    expect(deps.db.state.meta[0]).toMatchObject({ saved: true, deleted: false });
  });

  it('saves a web page with its Open Graph data and the cleaned URL', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { body: { input: WEB_URL, action: 'Save page', note: 'For the weekend' } });
    expect(res.body).toMatchObject({ ok: true, status: 'saved', message: 'Saved: How rockets work' });
    expect(res.body.item).toMatchObject({
      source_type: 'web',
      url: 'https://www.example.com/rockets',
      normalized_url: 'https://example.com/rockets',
      title: 'How rockets work',
      description: 'A long read about rockets.',
      thumbnail_url: 'https://cdn.example.com/rocket.jpg',
      site_name: 'Example Science',
      note: 'For the weekend',
      tags: ['Science'],
    });
    expect(deps.fetchPage).toHaveBeenCalledWith('https://www.example.com/rockets', expect.any(Object));
  });

  it('web duplicates are detected through the normalized URL', async () => {
    const { handler, deps } = setup();
    await call(handler, { body: { input: WEB_URL, action: 'save_item' } });
    const again = await call(handler, { body: { input: 'http://example.com/rockets/?fbclid=xyz', action: 'save_item' } });
    expect(again.body).toMatchObject({ status: 'duplicate', message: 'Already in BrainTube' });
    expect(deps.db.state.saved).toHaveLength(1);
  });

  it('still saves when the page cannot be fetched, using the hostname as title', async () => {
    const { handler } = setup();
    const res = await call(handler, { body: { input: 'https://down.example/article', action: 'save_item' } });
    expect(res.body).toMatchObject({ ok: true, status: 'saved', message: 'Saved: down.example' });
    expect(res.body.item.thumbnail_url).toBeNull();
  });

  it('does not save an error page (403 bot check) as the title, description or image', async () => {
    const { handler, deps } = setup();
    deps.fetchPage = vi.fn(async (url) => ({
      ok: false,
      status: 403,
      url,
      title: 'Just a moment...',
      description: 'Checking your browser before accessing the site.',
      image: 'https://challenges.example/logo.png',
      siteName: 'Cloudflare',
    }));
    const res = await call(handler, { body: { input: 'https://blocked.example/story', action: 'save_item' } });
    expect(res.body).toMatchObject({ ok: true, status: 'saved', message: 'Saved: blocked.example' });
    expect(res.body.item).toMatchObject({ title: 'blocked.example', site_name: 'blocked.example', thumbnail_url: null });
    expect(res.body.item.description ?? null).toBeNull();
  });

  it('saves an Instagram post with a fallback title when og tags are generic', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { body: { input: IG_TEXT, action: 'Save post' } });
    expect(res.body).toMatchObject({ ok: true, status: 'saved', message: 'Saved: Instagram post' });
    expect(res.body.item).toMatchObject({
      source_type: 'instagram',
      url: 'https://www.instagram.com/reel/C3xYz12AbCd/',
      normalized_url: 'https://www.instagram.com/reel/C3xYz12AbCd/',
      title: 'Instagram post',
      site_name: 'Instagram',
      thumbnail_url: null,
    });
    expect(deps.fetchPage).toHaveBeenCalledWith('https://www.instagram.com/reel/C3xYz12AbCd/', expect.any(Object));
  });

  it('422 when the YouTube video does not exist', async () => {
    const { handler } = setup();
    const res = await call(handler, { body: { input: 'https://youtu.be/AAAAAAAAAAA', action: 'save_item' } });
    expect(res).toMatchObject({ status: 422, body: { ok: false } });
  });

  it('503 when the YouTube quota is used up', async () => {
    const { handler } = setup({ youtube: createFakeYouTube({ quotaExceeded: true }) });
    const res = await call(handler, { body: { input: VIDEO_URL, action: 'save_item' } });
    expect(res.status).toBe(503);
    expect(res.body.message).toMatch(/quota/i);
  });
});

describe('share: tagging never blocks the save', () => {
  it('keeps the item pending when Groq is unavailable', async () => {
    const tagger = vi.fn(async () => ({ tags: [], status: 'pending', error: 'Groq HTTP 503' }));
    const { handler } = setup({ tagger });
    const res = await call(handler, { body: { input: WEB_URL, action: 'save_item' } });
    expect(res.body.status).toBe('saved');
    expect(res.body.item).toMatchObject({ tags: [], tags_status: 'pending' });
  });

  it('saves even if the tagger throws', async () => {
    const tagger = vi.fn(async () => {
      throw new Error('boom');
    });
    const { handler } = setup({ tagger });
    const res = await call(handler, { body: { input: WEB_URL, action: 'save_item' } });
    expect(res.status).toBe(200);
    expect(res.body.item.tags_status).toBe('pending');
  });

  it('skips tagging when the time budget is spent', async () => {
    const tagger = vi.fn();
    const deps = createDeps({ tagger });
    deps.fetchPage = vi.fn(async (url) => {
      deps.advance(8800); // a slow page eats the whole budget
      return { ok: true, url, title: 'Slow page' };
    });
    const handler = createShareHandler(deps);
    const res = await call(handler, { body: { input: WEB_URL, action: 'save_item' } });
    expect(res.body.status).toBe('saved');
    expect(tagger).not.toHaveBeenCalled();
    expect(res.body.item.tags_status).toBe('pending');
  });

  it('passes a timeout of at most 2 s to the tagger', async () => {
    const tagger = vi.fn(async () => ({ tags: [], status: 'done' }));
    const { handler } = setup({ tagger });
    await call(handler, { body: { input: WEB_URL, action: 'save_item' } });
    expect(tagger.mock.calls[0][1].timeoutMs).toBeLessThanOrEqual(2000);
  });
});

describe('share: follow_source and both', () => {
  it('follows the channel of a video without saving the video', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { body: { input: VIDEO_URL, action: 'Follow channel' } });
    expect(res.body).toMatchObject({ ok: true, status: 'followed', message: 'Following: 3Blue1Brown' });
    expect(deps.db.state.channels).toEqual([
      expect.objectContaining({
        id: 'UCYO_jab_esuFRV4b17AJtAw',
        user_id: USER_A,
        name: '3Blue1Brown',
        uploads_playlist_id: 'UUYO_jab_esuFRV4b17AJtAw',
        visible: true,
        category_id: null,
        cached_videos: [],
        last_synced_at: null,
      }),
    ]);
    expect(deps.db.state.saved).toHaveLength(0);
    expect(deps.db.state.meta).toHaveLength(0);
  });

  it('does not duplicate a followed channel', async () => {
    const { handler, deps } = setup();
    await call(handler, { body: { input: VIDEO_URL, action: 'follow_source' } });
    const again = await call(handler, { body: { input: VIDEO_URL, action: 'follow_source' } });
    expect(again.body).toMatchObject({ status: 'duplicate', message: 'Already following 3Blue1Brown' });
    expect(deps.db.state.channels).toHaveLength(1);
  });

  it('follows a channel from its @handle', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { body: { input: 'https://youtube.com/@veritasium/videos?si=x', action: 'follow_source' } });
    expect(res.body).toMatchObject({ status: 'followed', message: 'Following: Veritasium' });
    expect(deps.youtube.units.count).toBe(1);
  });

  it('follows a channel from its /channel/ id, and detects it as already followed without units', async () => {
    const { handler, deps } = setup();
    const url = 'https://www.youtube.com/channel/UCHnyfMqiRRG1u_2MsSQLbXA';
    await call(handler, { body: { input: url, action: 'follow_source' } });
    const before = deps.youtube.units.count;
    const again = await call(handler, { body: { input: url, action: 'follow_source' } });
    expect(again.body.status).toBe('duplicate');
    expect(deps.youtube.units.count).toBe(before);
  });

  it('"Save video" is not allowed for a channel link', async () => {
    const { handler } = setup();
    expect((await call(handler, { body: { input: 'https://www.youtube.com/@veritasium', action: 'save_item' } })).status).toBe(422);
  });

  it('both: saves the video and follows the channel with one videos.list call', async () => {
    const { handler, deps } = setup();
    const res = await call(handler, { body: { input: OTHER_VIDEO_URL, action: 'Both' } });
    expect(res.body).toMatchObject({ ok: true, status: 'both', message: 'Saved + following Rick Astley' });
    expect(res.body.item.video_id).toBe('dQw4w9WgXcQ');
    expect(res.body.channel.id).toBe('UCuAXFkgsw1L7xaCfnd5JJOw');
    expect(deps.youtube.getVideo).toHaveBeenCalledTimes(1);
    expect(deps.youtube.units.count).toBe(2); // videos.list + channels.list
  });

  it('both when already following: saves and says so', async () => {
    const { handler } = setup();
    await call(handler, { body: { input: OTHER_VIDEO_URL, action: 'follow_source' } });
    const res = await call(handler, { body: { input: OTHER_VIDEO_URL, action: 'both' } });
    expect(res.body.status).toBe('saved');
    expect(res.body.message).toMatch(/already following Rick Astley/);
  });

  it('both when everything exists: duplicate', async () => {
    const { handler } = setup();
    await call(handler, { body: { input: OTHER_VIDEO_URL, action: 'both' } });
    const res = await call(handler, { body: { input: OTHER_VIDEO_URL, action: 'both' } });
    expect(res.body).toMatchObject({ status: 'duplicate', message: 'Already in BrainTube' });
  });
});

describe('share: per-user isolation', () => {
  it('every user has their own saved items and channels', async () => {
    const { handler, deps } = setup();
    await call(handler, { token: TOKEN_A, body: { input: VIDEO_URL, action: 'both' } });
    const b = await call(handler, { token: TOKEN_B, body: { input: VIDEO_URL, action: 'both' } });
    expect(b.body.status).toBe('both');
    expect(deps.db.state.saved.map((r) => r.user_id).sort()).toEqual([USER_A, USER_B].sort());
    expect(deps.db.state.channels.map((r) => r.user_id).sort()).toEqual([USER_A, USER_B].sort());
    expect(deps.db.calls.every((c) => c.userId === USER_A || c.userId === USER_B)).toBe(true);
  });
});

describe('share: result field for the Shortcut offline queue', () => {
  it('ok for successes (including duplicates and inspect)', async () => {
    const { handler } = setup();
    expect((await call(handler, { body: { input: WEB_URL, action: 'inspect' } })).body.result).toBe('ok');
    expect((await call(handler, { body: { input: WEB_URL, action: 'save_item' } })).body.result).toBe('ok');
    expect((await call(handler, { body: { input: WEB_URL, action: 'save_item' } })).body.result).toBe('ok');
  });

  it('retry for problems that can go away (auth, rate limit, quota, server)', async () => {
    const { handler } = setup({ rateLimit: 0 });
    expect((await call(handler, { token: TOKEN_REVOKED, body: { input: WEB_URL } })).body.result).toBe('retry');
    expect((await call(handler, { body: { input: WEB_URL } })).body.result).toBe('retry');
    const quota = setup({ youtube: createFakeYouTube({ quotaExceeded: true }) });
    expect((await call(quota.handler, { body: { input: VIDEO_URL, action: 'save_item' } })).body.result).toBe('retry');
  });

  it('error for requests that will never work', async () => {
    const { handler } = setup();
    expect((await call(handler, { body: { input: 'https://www.instagram.com/natgeo/' } })).body.result).toBe('error');
    expect((await call(handler, { body: { input: 'no link here' } })).body.result).toBe('error');
    expect((await call(handler, { body: { input: WEB_URL, action: 'follow_source' } })).body.result).toBe('error');
  });
});
