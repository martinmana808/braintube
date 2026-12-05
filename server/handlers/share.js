// POST /api/share (Vercel entry: api/share.js)
//
// Saves links into BrainTube from the iOS Shortcut ("Send to BrainTube") or
// from the signed-in web app.
//
// Auth:  Authorization: Bearer bt_…   (share token, 60 requests/hour)
//        Authorization: Bearer <JWT>  (Supabase session of the web app)
// Body:  { "input": "<url or text containing a url>",
//          "action": "inspect" | "save_item" | "follow_source" | "both" | "<option label>",
//          "note": "optional" }
// Reply: { ok, result: 'ok'|'retry'|'error', message, ...extras }
//        (message is short and human, for a notification)

import {
  TYPE_LABELS,
  actionsFor,
  classifyLink,
  labelToAction,
  optionsFor,
} from '../../src/lib/links.js';
import { DuplicateError } from '../lib/db.js';
import { buildDeps } from '../lib/deps.js';
import { json, normalizeHeaders, parseJsonBody, preflight } from '../lib/http.js';
import { YouTubeError } from '../lib/youtube.js';

const MAX_INPUT_LENGTH = 4000;
const MAX_NOTE_LENGTH = 2000;
const MAX_DESCRIPTION_LENGTH = 2000;
const TAG_BUDGET_MS = 2000;

class UserFacingError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const shorten = (text, max = 80) => {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};

const truncate = (text, max) => (typeof text === 'string' && text.length > max ? text.slice(0, max) : text || null);

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Web page';
  }
};

const appendNote = (existing, note) => (existing && existing.trim() ? `${existing}\n${note}` : note);

const GENERIC_INSTAGRAM_TITLE = /^(instagram|log ?in\b.*|login • instagram|instagram\s*[•·|-].*)$/i;

// ---------------------------------------------------------------------------
// Tagging (inline, time-boxed, never fails the save)
// ---------------------------------------------------------------------------

async function tagItem(ctx, item) {
  const budget = Math.min(TAG_BUDGET_MS, ctx.remaining() - 700);
  if (!item || budget < 300) return item;
  try {
    const result = await ctx.deps.tagger(
      {
        source: item.source_type,
        title: item.title,
        description: item.description,
        channel: item.channel_title,
        site: item.site_name,
      },
      { timeoutMs: budget },
    );
    if (result.status === 'pending') return item;
    return await ctx.deps.db.updateSavedItem(ctx.userId, item.id, { tags: result.tags, tags_status: result.status });
  } catch (error) {
    ctx.log.error?.('[share] tagging skipped:', error?.message);
    return item;
  }
}

// ---------------------------------------------------------------------------
// Save
// ---------------------------------------------------------------------------

async function markVideoSaved(ctx, videoId, meta) {
  const { db } = ctx.deps;
  const now = new Date(ctx.deps.now()).toISOString();
  if (meta) {
    if (meta.saved && !meta.deleted && !ctx.note) return;
    const patch = { saved: true, deleted: false, last_updated: now };
    if (ctx.note) patch.notes = appendNote(meta.notes, ctx.note);
    await db.updateVideoMeta(ctx.userId, videoId, patch);
    return;
  }
  const row = { video_id: videoId, seen: false, saved: true, deleted: false, last_updated: now };
  if (ctx.note) row.notes = ctx.note;
  try {
    await db.insertVideoMeta(ctx.userId, row);
  } catch (error) {
    if (!(error instanceof DuplicateError)) throw error;
    const current = await db.getVideoMeta(ctx.userId, videoId);
    await markVideoSaved(ctx, videoId, current);
  }
}

async function saveYouTubeVideo(ctx) {
  const { db, youtube } = ctx.deps;
  const { link, userId } = ctx;
  const [existing, meta] = await Promise.all([
    db.findSavedItem(userId, link.normalizedUrl),
    db.getVideoMeta(userId, link.videoId),
  ]);

  // Already saved = the app's switch is on AND we hold the metadata row.
  // A legacy save (switch on, no saved_items row) gets its row backfilled.
  const duplicate = Boolean(meta?.saved && !meta?.deleted);
  let item = existing;
  let video = null;
  let created = false;

  if (!existing) {
    video = await youtube.getVideo(link.videoId);
    if (!video) throw new UserFacingError(422, 'That YouTube video could not be found');
    try {
      item = await db.insertSavedItem(userId, {
        source_type: 'youtube',
        url: link.url,
        normalized_url: link.normalizedUrl,
        title: video.title || 'YouTube video',
        description: truncate(video.description, MAX_DESCRIPTION_LENGTH),
        thumbnail_url: video.thumbnail || `https://i.ytimg.com/vi/${link.videoId}/hqdefault.jpg`,
        site_name: 'YouTube',
        video_id: link.videoId,
        channel_id: video.channelId || null,
        channel_title: video.channelTitle || null,
        duration: video.duration || null,
        published_at: video.publishedAt || null,
        tags_status: 'pending',
      });
      created = true;
    } catch (error) {
      if (!(error instanceof DuplicateError)) throw error;
      item = await db.findSavedItem(userId, link.normalizedUrl);
    }
  }

  await markVideoSaved(ctx, link.videoId, meta);
  if (created) item = await tagItem(ctx, item);
  return { duplicate, item, video };
}

async function saveWebOrInstagram(ctx) {
  const { db } = ctx.deps;
  const { link, userId } = ctx;
  const isInstagram = link.kind === 'instagram_post';

  const existing = await db.findSavedItem(userId, link.normalizedUrl);
  if (existing) {
    const item = ctx.note
      ? await db.updateSavedItem(userId, existing.id, { note: appendNote(existing.note, ctx.note) })
      : existing;
    return { duplicate: true, item };
  }

  const timeoutMs = Math.max(1000, Math.min(8000, ctx.remaining() - 1000));
  const fetched = await ctx.deps.fetchPage(isInstagram ? link.normalizedUrl : link.url, { timeoutMs });
  // A 403/404/5xx answer is an error page ("Just a moment...", "Access denied"),
  // not the page that was shared: fall back to the hostname instead.
  const page = fetched?.ok ? fetched : null;

  let title = page?.title;
  let image = page?.image;
  let siteName = page?.siteName;
  if (isInstagram) {
    siteName = 'Instagram';
    if (!title || GENERIC_INSTAGRAM_TITLE.test(title.trim()) || title === hostOf(link.url)) {
      title = 'Instagram post';
      image = undefined; // a generic page means the image is just the logo
    }
  }

  let item;
  try {
    item = await db.insertSavedItem(userId, {
      source_type: isInstagram ? 'instagram' : 'web',
      url: link.url,
      normalized_url: link.normalizedUrl,
      title: title || hostOf(link.url),
      description: truncate(page?.description, MAX_DESCRIPTION_LENGTH),
      thumbnail_url: image || null,
      site_name: siteName || hostOf(link.url),
      note: ctx.note,
      tags_status: 'pending',
    });
  } catch (error) {
    if (!(error instanceof DuplicateError)) throw error;
    return { duplicate: true, item: await db.findSavedItem(userId, link.normalizedUrl) };
  }
  return { duplicate: false, item: await tagItem(ctx, item) };
}

const saveItem = (ctx) => (ctx.link.kind === 'youtube_video' ? saveYouTubeVideo(ctx) : saveWebOrInstagram(ctx));

// ---------------------------------------------------------------------------
// Follow
// ---------------------------------------------------------------------------

async function followSource(ctx, knownVideo) {
  const { db, youtube } = ctx.deps;
  const { link, userId } = ctx;

  let channelId = null;
  let info = null;

  if (link.kind === 'youtube_video') {
    channelId = knownVideo?.channelId;
    if (!channelId) {
      const saved = await db.findSavedItem(userId, link.normalizedUrl);
      channelId = saved?.channel_id || null;
    }
    if (!channelId) {
      const video = await youtube.getVideo(link.videoId);
      if (!video) throw new UserFacingError(422, 'That YouTube video could not be found');
      channelId = video.channelId;
    }
  } else if (link.channelRef.type === 'id') {
    channelId = link.channelRef.value;
  } else {
    info = await youtube.getChannel(link.channelRef);
    if (!info) throw new UserFacingError(422, 'That YouTube channel could not be found');
    channelId = info.id;
  }

  const existing = await db.findChannel(userId, channelId);
  if (existing) return { duplicate: true, channel: existing };

  if (!info) info = await youtube.getChannel({ type: 'id', value: channelId });
  if (!info) throw new UserFacingError(422, 'That YouTube channel could not be found');

  try {
    const channel = await db.insertChannel(userId, {
      id: info.id,
      name: info.name,
      thumbnail: info.thumbnail || null,
      uploads_playlist_id: info.uploadsPlaylistId,
      visible: true,
      category_id: null,
      cached_videos: [], // the app seeds videos on its next sync
      last_synced_at: null,
    });
    return { duplicate: false, channel };
  } catch (error) {
    if (!(error instanceof DuplicateError)) throw error;
    return { duplicate: true, channel: await db.findChannel(userId, channelId) };
  }
}

// ---------------------------------------------------------------------------
// Inspect
// ---------------------------------------------------------------------------

async function inspect(ctx) {
  const { db, youtube } = ctx.deps;
  const { link, userId } = ctx;
  const result = { ok: true, type: link.kind, url: link.url, options: optionsFor(link.kind) };

  if (link.kind === 'youtube_video') {
    const [oembed, saved, meta] = await Promise.all([
      youtube.getOEmbed(link.normalizedUrl),
      db.findSavedItem(userId, link.normalizedUrl),
      db.getVideoMeta(userId, link.videoId),
    ]);
    if (oembed?.title) result.title = oembed.title;
    if (oembed?.authorName) result.channelTitle = oembed.authorName;
    result.alreadySaved = Boolean(meta?.saved && !meta?.deleted);
    if (saved?.channel_id) result.alreadyFollowing = Boolean(await db.findChannel(userId, saved.channel_id));
  } else if (link.kind === 'youtube_channel') {
    if (link.channelRef.type === 'id') {
      const channel = await db.findChannel(userId, link.channelRef.value);
      result.alreadyFollowing = Boolean(channel);
      if (channel?.name) result.title = channel.name;
    }
  } else {
    const saved = await db.findSavedItem(userId, link.normalizedUrl);
    result.alreadySaved = Boolean(saved);
    if (saved?.title) result.title = saved.title;
  }

  const label = TYPE_LABELS[link.kind];
  if (result.alreadySaved) result.message = `Already in BrainTube${result.title ? `: ${shorten(result.title)}` : ''}`;
  else if (result.alreadyFollowing) result.message = `Already following ${result.title ? shorten(result.title) : 'this channel'}`;
  else result.message = result.title ? `${label}: ${shorten(result.title)}` : label;
  return result;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function perform(action, ctx) {
  const type = ctx.link.kind;

  if (action === 'save_item') {
    const saved = await saveItem(ctx);
    if (saved.duplicate) {
      return {
        ok: true,
        type,
        status: 'duplicate',
        message: ctx.note ? 'Already in BrainTube (note added)' : 'Already in BrainTube',
        item: saved.item,
      };
    }
    return { ok: true, type, status: 'saved', message: `Saved: ${shorten(saved.item?.title)}`, item: saved.item };
  }

  if (action === 'follow_source') {
    const followed = await followSource(ctx);
    const name = shorten(followed.channel?.name || 'this channel');
    return followed.duplicate
      ? { ok: true, type, status: 'duplicate', message: `Already following ${name}`, channel: followed.channel }
      : { ok: true, type, status: 'followed', message: `Following: ${name}`, channel: followed.channel };
  }

  // both
  const saved = await saveItem(ctx);
  const followed = await followSource(ctx, saved.video);
  const name = shorten(followed.channel?.name || 'this channel', 60);
  const base = { ok: true, type, item: saved.item, channel: followed.channel };
  if (!saved.duplicate && !followed.duplicate) return { ...base, status: 'both', message: `Saved + following ${name}` };
  if (saved.duplicate && !followed.duplicate) return { ...base, status: 'followed', message: `Already saved · now following ${name}` };
  if (!saved.duplicate && followed.duplicate) {
    return { ...base, status: 'saved', message: `Saved: ${shorten(saved.item?.title, 60)} · already following ${name}` };
  }
  return { ...base, status: 'duplicate', message: 'Already in BrainTube' };
}

const VERBS = { save_item: 'save', follow_source: 'follow', both: 'save and follow' };

// The iOS Shortcut cannot read HTTP status codes, so every reply also carries
// `result`: 'ok' (done), 'retry' (keep it in the offline queue: auth, rate
// limit, server trouble) or 'error' (will never work: drop it).
const RETRY_STATUSES = new Set([401, 429, 500, 502, 503, 504]);
const respond = (statusCode, body) => {
  const result = body.ok ? 'ok' : RETRY_STATUSES.has(statusCode) ? 'retry' : 'error';
  return json(statusCode, { result, ...body });
};

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

/**
 * createShareHandler(deps | () => deps) -> Lambda-style handler.
 * deps: { auth, db, youtube, fetchPage, tagger, now, deadlineMs, log }
 */
export function createShareHandler(depsOrFactory) {
  const getDeps = typeof depsOrFactory === 'function' ? depsOrFactory : () => depsOrFactory;

  return async function shareHandler(event) {
    const method = String(event?.httpMethod || 'GET').toUpperCase();
    if (method === 'OPTIONS') return preflight();
    if (method !== 'POST') return respond(405, { ok: false, message: 'Use POST' });

    let deps;
    try {
      deps = getDeps();
    } catch (error) {
      console.error('[share] configuration error:', error?.message);
      return respond(500, { ok: false, message: 'BrainTube server is not configured' });
    }
    const log = deps.log || console;
    const startedAt = deps.now();
    const remaining = () => (deps.deadlineMs ?? 9000) - (deps.now() - startedAt);

    try {
      const auth = await deps.auth(normalizeHeaders(event.headers));
      if (!auth.ok) return respond(auth.status, { ok: false, message: auth.message });

      const body = parseJsonBody(event);
      if (!body.ok) return respond(400, { ok: false, message: 'The request body must be JSON' });

      const { input, note } = body.value;
      const rawAction = body.value.action ?? 'inspect';
      const action = labelToAction(rawAction);
      if (!action) return respond(400, { ok: false, message: `Unknown action: ${shorten(rawAction, 40)}` });
      if (typeof input !== 'string' || !input.trim()) return respond(400, { ok: false, message: 'Missing input' });
      if (input.length > MAX_INPUT_LENGTH) return respond(400, { ok: false, message: 'Input is too long' });

      const link = classifyLink(input);
      if (link.kind === 'invalid') return respond(400, { ok: false, type: 'invalid', message: "That doesn't look like a link" });
      if (link.kind === 'instagram_profile') {
        return respond(422, { ok: false, type: link.kind, message: "Instagram profiles can't be followed" });
      }

      const ctx = {
        deps,
        log,
        link,
        userId: auth.userId,
        note: typeof note === 'string' && note.trim() ? note.trim().slice(0, MAX_NOTE_LENGTH) : null,
        remaining,
      };

      if (action === 'inspect') return respond(200, await inspect(ctx));

      if (!actionsFor(link.kind).includes(action)) {
        return respond(422, {
          ok: false,
          type: link.kind,
          message: `Can't ${VERBS[action]} a ${TYPE_LABELS[link.kind].toLowerCase()}`,
          options: optionsFor(link.kind),
        });
      }

      return respond(200, await perform(action, ctx));
    } catch (error) {
      if (error instanceof UserFacingError) return respond(error.status, { ok: false, message: error.message });
      if (error instanceof YouTubeError) {
        log.error?.('[share] youtube error:', error.code, error.message);
        if (error.code === 'QUOTA') return respond(503, { ok: false, message: 'YouTube quota is used up for today. Try again tomorrow' });
        if (error.code === 'CONFIG') return respond(500, { ok: false, message: 'YouTube is not configured on the server' });
        return respond(502, { ok: false, message: 'YouTube did not answer. Try again' });
      }
      log.error?.('[share] failed:', error?.message);
      return respond(500, { ok: false, message: 'Something went wrong. Try again' });
    }
  };
}

export const handler = createShareHandler(() => buildDeps());
