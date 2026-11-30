import { format, formatDistanceToNowStrict, isToday, isYesterday, isThisYear } from 'date-fns';

/** ISO 8601 duration (PT1H2M3S) -> seconds. Unknown -> 0. */
export function parseDuration(iso) {
  if (!iso) return 0;
  const match = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return 0;
  const [, d, h, m, s] = match.map((part) => Number(part) || 0);
  return d * 86400 + h * 3600 + m * 60 + s;
}

/** ISO 8601 duration -> "12:03" or "1:02:03". Unknown -> "". */
export function formatDuration(iso) {
  const total = parseDuration(iso);
  if (!total) return '';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export const SHORT_MAX_SECONDS = 180;

/** Shorts = known duration of 3 minutes or less. */
export function isShortDuration(iso) {
  const seconds = parseDuration(iso);
  return seconds > 0 && seconds <= SHORT_MAX_SECONDS;
}

export function timeAgo(date) {
  if (!date) return '';
  try {
    return formatDistanceToNowStrict(new Date(date), { addSuffix: true });
  } catch {
    return '';
  }
}

/** "Today", "Yesterday", "3 Nov", "3 Nov 2024". */
export function friendlyDate(date) {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  if (isToday(d)) return 'Today';
  if (isYesterday(d)) return 'Yesterday';
  return format(d, isThisYear(d) ? 'd MMM' : 'd MMM yyyy');
}

export function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function faviconFor(url) {
  const host = hostname(url);
  return host ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64` : null;
}

export const youtubeUrl = (videoId) => `https://www.youtube.com/watch?v=${videoId}`;
export const youtubeThumb = (videoId) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

export function compactNumber(n) {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0);
}
