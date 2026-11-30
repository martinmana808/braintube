import { addYoutubeUsage } from './quota';

const API = 'https://www.googleapis.com/youtube/v3';

export class QuotaExceededError extends Error {
  constructor() {
    super('DAILY_QUOTA_EXCEEDED');
    this.name = 'QuotaExceededError';
  }
}

async function call(path, params, apiKey, units) {
  addYoutubeUsage(units);
  const query = new URLSearchParams({ ...params, key: apiKey });
  const response = await fetch(`${API}/${path}?${query}`);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const reason = body.error?.errors?.[0]?.reason;
    if (response.status === 403 && (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded')) {
      throw new QuotaExceededError();
    }
    throw new Error(body.error?.message || `YouTube API error (${response.status})`);
  }
  return response.json();
}

/**
 * Latest uploads of a channel (playlistItems.list, 1 unit) plus durations for
 * videos we have not seen before (videos.list, 1 unit). Same shape as v1's cache:
 * { id, title, thumbnail, channelTitle, channelId, publishedAt, duration }.
 */
export async function fetchLatestUploads(apiKey, uploadsPlaylistId, known = []) {
  const data = await call(
    'playlistItems',
    { part: 'snippet', playlistId: uploadsPlaylistId, maxResults: '10' },
    apiKey,
    1,
  );
  const items = data.items || [];
  if (!items.length) return [];

  const knownById = new Map(known.map((video) => [video.id, video]));
  const newIds = items
    .map((item) => item.snippet.resourceId.videoId)
    .filter((id) => !knownById.get(id)?.duration);

  const durations = {};
  if (newIds.length) {
    const details = await call('videos', { part: 'contentDetails', id: newIds.join(',') }, apiKey, 1);
    for (const item of details.items || []) durations[item.id] = item.contentDetails.duration;
  }

  return items
    .filter((item) => item.snippet.title !== 'Private video' && item.snippet.title !== 'Deleted video')
    .map((item) => {
      const id = item.snippet.resourceId.videoId;
      const thumbs = item.snippet.thumbnails || {};
      return {
        id,
        title: item.snippet.title,
        thumbnail: thumbs.medium?.url || thumbs.high?.url || thumbs.default?.url || '',
        channelTitle: item.snippet.videoOwnerChannelTitle || item.snippet.channelTitle,
        channelId: item.snippet.videoOwnerChannelId || item.snippet.channelId,
        publishedAt: item.contentDetails?.videoPublishedAt || item.snippet.publishedAt,
        duration: durations[id] || knownById.get(id)?.duration || '',
      };
    });
}
