// Daily YouTube Data API usage counter for this browser (10,000 units/day).
// Same localStorage keys as v1 so the count carries over.

export const YOUTUBE_DAILY_LIMIT = 10000;

const KEYS = {
  youtube: 'bt_quota_youtube',
  date: 'bt_quota_date',
};

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time

function resetIfNewDay() {
  if (localStorage.getItem(KEYS.date) !== today()) {
    localStorage.setItem(KEYS.date, today());
    localStorage.setItem(KEYS.youtube, '0');
  }
}

export function getYoutubeUsage() {
  resetIfNewDay();
  return Number.parseInt(localStorage.getItem(KEYS.youtube) || '0', 10);
}

export function addYoutubeUsage(units) {
  resetIfNewDay();
  const next = getYoutubeUsage() + units;
  localStorage.setItem(KEYS.youtube, String(next));
  window.dispatchEvent(new Event('bt:quota'));
  return next;
}
