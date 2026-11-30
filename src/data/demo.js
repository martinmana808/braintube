// Dev-only demo data: open http://localhost:5173/?demo to see the UI with
// fixtures, without signing in and without touching Supabase.

export const IS_DEMO =
  import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('demo');

export const DEMO_USER = {
  id: 'demo-user',
  email: 'demo@braintube.local',
  user_metadata: { full_name: 'Demo User' },
};

const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString();

const video = (id, title, channel, h, duration) => ({
  id,
  title,
  thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
  channelTitle: channel.name,
  channelId: channel.id,
  publishedAt: hoursAgo(h),
  duration,
});

const ch = (id, name, categoryId) => ({
  id,
  name,
  thumbnail: '',
  uploadsPlaylistId: id.replace(/^UC/, 'UU'),
  categoryId,
  visible: true,
  lastSyncedAt: new Date().toISOString(),
  cachedVideos: [],
});

export function demoState() {
  const categories = [
    { id: 'cat-learn', name: 'Learning' },
    { id: 'cat-tech', name: 'Tech' },
    { id: 'cat-fun', name: 'Music' },
  ];

  const blue = ch('UCYO_jab_esuFRV4b17AJtAw', '3Blue1Brown', 'cat-learn');
  const karpathy = ch('UCXUPKJO5MZQN11PqgIvyuvQ', 'Andrej Karpathy', 'cat-tech');
  const fireship = ch('UCsBjURrPoezykLs9EqgamOA', 'Fireship', 'cat-tech');
  const veritasium = ch('UCHnyfMqiRRG1u-2MsSQLbXA', 'Veritasium', 'cat-learn');
  const rick = ch('UCuAXFkgsw1L7xaCfnd5JJOw', 'Rick Astley', 'cat-fun');
  const psy = ch('UCrDkAvwZum-UTjHmzDI2iIw', 'officialpsy', null);

  blue.cachedVideos = [
    video('wjZofJX0v4M', 'Transformers, the tech behind LLMs | Deep Learning Chapter 5', blue, 3, 'PT27M14S'),
    video('aircAruvnKk', 'But what is a neural network? | Deep learning chapter 1', blue, 70, 'PT18M40S'),
  ];
  karpathy.cachedVideos = [
    video('7xTGNNLPyMI', 'Deep Dive into LLMs like ChatGPT', karpathy, 5, 'PT3H31M24S'),
    video('zjkBMFhNj_g', '[1hr Talk] Intro to Large Language Models', karpathy, 52, 'PT59M48S'),
    video('kCc8FmEb1nY', "Let's build GPT: from scratch, in code, spelled out.", karpathy, 120, 'PT1H56M20S'),
  ];
  fireship.cachedVideos = [
    video('Tn6-PIqc4UM', 'React in 100 Seconds', fireship, 1.5, 'PT2M12S'),
  ];
  veritasium.cachedVideos = [
    video('HeQX2HjkcNo', "Math's Fundamental Flaw", veritasium, 28, 'PT34M0S'),
  ];
  rick.cachedVideos = [
    video('dQw4w9WgXcQ', 'Rick Astley - Never Gonna Give You Up (Official Video)', rick, 8, 'PT3M33S'),
  ];
  psy.cachedVideos = [
    video('9bZkp7q19f0', 'PSY - GANGNAM STYLE (강남스타일) M/V', psy, 96, 'PT4M13S'),
  ];

  const channels = [blue, karpathy, fireship, veritasium, rick, psy];

  const videoStates = {
    'aircAruvnKk': { seen: true, saved: false, deleted: false, notes: '', customTitle: null, lastUpdated: Date.now() },
    'kCc8FmEb1nY': { seen: false, saved: true, deleted: false, notes: 'Watch with a notebook. Rebuild the bigram model first.', customTitle: null, lastUpdated: Date.now() - 3600_000 },
    '9bZkp7q19f0': { seen: false, saved: false, deleted: true, notes: '', customTitle: null, lastUpdated: Date.now() },
  };

  const savedItems = [
    {
      id: '00000000-0000-4000-8000-000000000001',
      source_type: 'web',
      url: 'https://paulgraham.com/greatwork.html',
      normalized_url: 'https://paulgraham.com/greatwork.html',
      title: 'How to Do Great Work',
      description: 'If you collected lists of techniques for doing great work in a lot of different fields, what would the intersection look like?',
      thumbnail_url: null,
      site_name: 'paulgraham.com',
      tags: ['Productivity', 'Philosophy'],
      tags_status: 'done',
      note: '',
      saved_at: hoursAgo(0.4),
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      source_type: 'instagram',
      url: 'https://www.instagram.com/p/C9x1AbCdEfG/',
      normalized_url: 'https://www.instagram.com/p/C9x1AbCdEfG/',
      title: 'Instagram post',
      description: '',
      thumbnail_url: null,
      site_name: 'Instagram',
      tags: ['Food'],
      tags_status: 'done',
      note: '',
      saved_at: hoursAgo(20),
    },
    {
      id: '00000000-0000-4000-8000-000000000003',
      source_type: 'web',
      url: 'https://react.dev/blog/2024/12/05/react-19',
      normalized_url: 'https://react.dev/blog/2024/12/05/react-19',
      title: 'React v19',
      description: 'React 19 is now available on npm! In this post, we give an overview of the new features in React 19.',
      thumbnail_url: 'https://react.dev/images/og-home.png',
      site_name: 'React',
      tags: ['Programming', 'Web Development'],
      tags_status: 'done',
      note: '',
      saved_at: hoursAgo(30),
    },
  ];

  return { channels, categories, videoStates, savedItems };
}
