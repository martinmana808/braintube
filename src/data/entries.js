// Pure helpers that turn raw data (channel caches, video_metadata, saved_items)
// into "entries": the one shape every card, column and the viewer understand.
//
// Entry {
//   key: 'yt:<videoId>' | 'item:<uuid>'
//   kind: 'youtube' | 'web' | 'instagram'
//   title, originalTitle, thumbnail, url
//   videoId?, channelId?, channelTitle?, publishedAt?, duration?   (youtube)
//   siteName?, description?                                        (web / instagram)
//   itemId?, tags[], tagsStatus?, savedAt?, note
//   seen, saved, deleted
// }

import { hostname, isShortDuration, parseDuration, SHORT_MAX_SECONDS, youtubeThumb, youtubeUrl } from '../lib/format';

export const EMPTY_STATE = Object.freeze({ seen: false, saved: false, deleted: false, notes: '', customTitle: null, lastUpdated: 0 });

export function mapChannelRow(row) {
  return {
    id: row.id,
    name: row.name,
    thumbnail: row.thumbnail || '',
    uploadsPlaylistId: row.uploads_playlist_id,
    categoryId: row.category_id ?? null,
    visible: row.visible !== false,
    cachedVideos: Array.isArray(row.cached_videos) ? row.cached_videos : [],
    lastSyncedAt: row.last_synced_at,
  };
}

export function mapVideoStateRows(rows) {
  const states = {};
  for (const row of rows) {
    states[row.video_id] = {
      seen: Boolean(row.seen),
      saved: Boolean(row.saved),
      deleted: Boolean(row.deleted),
      notes: row.notes || '',
      customTitle: row.custom_title || null,
      lastUpdated: row.last_updated ? Date.parse(row.last_updated) : 0,
    };
  }
  return states;
}

export function youtubeEntry(videoId, video, state = EMPTY_STATE, item = null) {
  const original = video?.title || item?.title || 'Untitled video';
  return {
    key: `yt:${videoId}`,
    kind: 'youtube',
    videoId,
    title: state.customTitle || original,
    originalTitle: original,
    thumbnail: video?.thumbnail || item?.thumbnail_url || youtubeThumb(videoId),
    url: youtubeUrl(videoId),
    channelId: video?.channelId || item?.channel_id || null,
    channelTitle: video?.channelTitle || item?.channel_title || '',
    publishedAt: video?.publishedAt || item?.published_at || null,
    duration: video?.duration || item?.duration || '',
    siteName: 'YouTube',
    itemId: item?.id || null,
    tags: item?.tags || [],
    tagsStatus: item?.tags_status || null,
    savedAt: item?.saved_at || (state.saved && state.lastUpdated ? new Date(state.lastUpdated).toISOString() : null),
    note: state.notes || '',
    seen: Boolean(state.seen),
    saved: Boolean(state.saved),
    deleted: Boolean(state.deleted),
  };
}

export function linkEntry(item) {
  const fallbackTitle = item.source_type === 'instagram' ? 'Instagram post' : hostname(item.url) || 'Saved page';
  return {
    key: `item:${item.id}`,
    kind: item.source_type,
    title: item.title || fallbackTitle,
    originalTitle: item.title || fallbackTitle,
    thumbnail: item.thumbnail_url || null,
    url: item.url,
    siteName: item.site_name || (item.source_type === 'instagram' ? 'Instagram' : hostname(item.url)),
    description: item.description || '',
    itemId: item.id,
    tags: item.tags || [],
    tagsStatus: item.tags_status || null,
    savedAt: item.saved_at,
    note: item.note || '',
    seen: false,
    saved: true,
    deleted: false,
  };
}

/** All feed videos from every channel cache, newest first, de-duplicated. */
export function collectFeedVideos(channels) {
  const byId = new Map();
  for (const channel of channels) {
    for (const video of channel.cachedVideos) {
      if (video?.id && !byId.has(video.id)) byId.set(video.id, video);
    }
  }
  return [...byId.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

/**
 * Saved column contents.
 * YouTube: video_metadata.saved is the switch; metadata comes from the feed,
 * the saved_items row, or the v1 local cache (in that order).
 * Web / Instagram: every saved_items row.
 */
export function collectSavedEntries({ videoStates, savedItems, feedById, legacyById }) {
  const youtubeItems = new Map();
  for (const item of savedItems) {
    if (item.source_type === 'youtube' && item.video_id) youtubeItems.set(item.video_id, item);
  }

  const entries = [];
  const included = new Set();

  for (const [videoId, state] of Object.entries(videoStates)) {
    if (!state.saved || state.deleted) continue;
    const video = feedById.get(videoId) || legacyById.get(videoId);
    const item = youtubeItems.get(videoId);
    if (!video && !item) continue;
    entries.push(youtubeEntry(videoId, video, state, item));
    included.add(videoId);
  }

  // A saved_items row with no video_metadata row at all (e.g. written by the
  // Shortcut a moment ago) still counts as saved.
  for (const [videoId, item] of youtubeItems) {
    if (included.has(videoId) || videoStates[videoId]) continue;
    entries.push(youtubeEntry(videoId, feedById.get(videoId), { ...EMPTY_STATE, saved: true }, item));
  }

  for (const item of savedItems) {
    if (item.source_type !== 'youtube') entries.push(linkEntry(item));
  }

  return entries.sort((a, b) => (Date.parse(b.savedAt || 0) || 0) - (Date.parse(a.savedAt || 0) || 0));
}

/** Builds the filter predicate shared by every column. */
export function makeEntryFilter({ search, duration, source, soloChannelIds, soloCategoryIds, channelsById }) {
  const query = search.trim().toLowerCase();
  const soloActive = soloChannelIds.length > 0 || soloCategoryIds.length > 0;

  return (entry) => {
    if (source !== 'all' && entry.kind !== source) return false;

    if (duration !== 'ALL') {
      if (entry.kind !== 'youtube') return false;
      const seconds = parseDuration(entry.duration);
      if (duration === 'SHORT' && !isShortDuration(entry.duration)) return false;
      if (duration === 'LONG' && seconds <= SHORT_MAX_SECONDS) return false;
    }

    if (soloActive) {
      if (entry.kind !== 'youtube') return false;
      const channel = channelsById.get(entry.channelId);
      const bySolo = soloChannelIds.includes(entry.channelId);
      const byCategory = Boolean(channel?.categoryId && soloCategoryIds.includes(channel.categoryId));
      if (!bySolo && !byCategory) return false;
    }

    if (query) {
      const haystack = [entry.title, entry.originalTitle, entry.channelTitle, entry.siteName, ...(entry.tags || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  };
}

/** Row written to saved_items when a YouTube video gets saved from the app. */
export function youtubeSavedItemRow({ userId, entry, savedAt }) {
  const url = youtubeUrl(entry.videoId);
  return {
    id: crypto.randomUUID(),
    user_id: userId,
    source_type: 'youtube',
    url,
    normalized_url: url,
    title: entry.originalTitle || entry.title,
    description: null,
    thumbnail_url: entry.thumbnail || youtubeThumb(entry.videoId),
    site_name: 'YouTube',
    tags: [],
    tags_status: 'pending',
    note: null,
    saved_at: savedAt || new Date().toISOString(),
    video_id: entry.videoId,
    channel_id: entry.channelId,
    channel_title: entry.channelTitle || null,
    duration: entry.duration || null,
    published_at: entry.publishedAt || null,
  };
}
