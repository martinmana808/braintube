// Server-side YouTube lookups for "Send to BrainTube".
//
// Same lookups and output shape as src/services/youtube.js in the app, but
// without the browser-only quota counter: units are logged as
// `[quota] youtube +N (...)` so they show up in the Netlify function logs.
//
// Costs: videos.list = 1 unit, channels.list = 1 unit, oEmbed = free.
// search.list (100 units) is never used.

const API = 'https://www.googleapis.com/youtube/v3';

export class YouTubeError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'YouTubeError';
    this.code = code; // 'QUOTA' | 'CONFIG' | 'UPSTREAM'
  }
}

const bestThumbnail = (thumbnails = {}, order = ['maxres', 'high', 'medium', 'default']) => {
  for (const size of order) {
    if (thumbnails[size]?.url) return thumbnails[size].url;
  }
  return undefined;
};

export function createYouTubeClient({ apiKey, fetchImpl = fetch, fetchPage, log = console.log } = {}) {
  const call = async (endpoint, params, label) => {
    if (!apiKey) throw new YouTubeError('YouTube API key missing on the server', 'CONFIG');
    const query = new URLSearchParams({ ...params, key: apiKey });
    log(`[quota] youtube +1 (${label})`);
    const response = await fetchImpl(`${API}/${endpoint}?${query}`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const reason = body?.error?.errors?.[0]?.reason;
      if (response.status === 403 && (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded')) {
        throw new YouTubeError('YouTube quota exceeded for today', 'QUOTA');
      }
      if (response.status === 400 && reason === 'keyInvalid') {
        throw new YouTubeError('YouTube API key is invalid', 'CONFIG');
      }
      throw new YouTubeError(`YouTube API error ${response.status}`, 'UPSTREAM');
    }
    return response.json();
  };

  /** videos.list (1 unit). Returns null when the video does not exist. */
  async function getVideo(videoId) {
    const data = await call('videos', { part: 'snippet,contentDetails', id: videoId }, 'videos.list');
    const item = data?.items?.[0];
    if (!item) return null;
    return {
      id: item.id,
      title: item.snippet?.title,
      description: item.snippet?.description,
      channelId: item.snippet?.channelId,
      channelTitle: item.snippet?.channelTitle,
      publishedAt: item.snippet?.publishedAt,
      duration: item.contentDetails?.duration || '',
      thumbnail: bestThumbnail(item.snippet?.thumbnails),
    };
  }

  const channelsList = async (params) => {
    const data = await call('channels', { part: 'snippet,contentDetails', ...params }, 'channels.list');
    const item = data?.items?.[0];
    if (!item) return null;
    return {
      id: item.id,
      name: item.snippet?.title,
      thumbnail: bestThumbnail(item.snippet?.thumbnails, ['default', 'medium', 'high']),
      uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads || `UU${item.id.slice(2)}`,
      handle: item.snippet?.customUrl,
    };
  };

  const channelIdFromPage = async (url) => {
    if (!fetchPage) return null;
    const page = await fetchPage(url, { timeoutMs: 4000 });
    for (const candidate of [page.canonicalUrl, page.ogUrl]) {
      const match = /\/channel\/(UC[A-Za-z0-9_-]{22})/.exec(candidate || '');
      if (match) return match[1];
    }
    return null;
  };

  /**
   * Resolves a channelRef from src/lib/links.js ({type, value}) with
   * channels.list (1 unit per attempt). Custom /c/ URLs are first resolved for
   * free by reading the channel page's canonical link. Returns null if not found.
   */
  async function getChannel(ref) {
    if (!ref?.value) return null;
    switch (ref.type) {
      case 'id':
        return channelsList({ id: ref.value });
      case 'handle':
        return channelsList({ forHandle: `@${ref.value.replace(/^@/, '')}` });
      case 'user':
        return channelsList({ forUsername: ref.value });
      case 'custom': {
        const id = await channelIdFromPage(`https://www.youtube.com/c/${encodeURIComponent(ref.value)}`);
        if (id) return channelsList({ id });
        return (await channelsList({ forHandle: `@${ref.value}` })) || channelsList({ forUsername: ref.value });
      }
      default:
        return null;
    }
  }

  /** oEmbed: free, no key. Returns null on any failure. */
  async function getOEmbed(videoUrl, { timeoutMs = 1500 } = {}) {
    try {
      const response = await fetchImpl(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`,
        { signal: AbortSignal.timeout(timeoutMs) },
      );
      if (!response.ok) return null;
      const data = await response.json();
      return {
        title: data.title,
        authorName: data.author_name,
        authorUrl: data.author_url,
        thumbnailUrl: data.thumbnail_url,
      };
    } catch {
      return null;
    }
  }

  return { getVideo, getChannel, getOEmbed };
}
