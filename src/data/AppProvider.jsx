/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { startOfDay } from 'date-fns';
import { toast } from 'sonner';
import { forgetStoredSession, supabase } from '../lib/supabase';
import { LEGACY_KEYS, readJSON, userKey, writeJSON } from '../lib/storage';
import { createOutbox } from '../lib/outbox';
import { createDebouncedWriter } from '../lib/debouncedWriter';
import { fetchLatestUploads, QuotaExceededError } from '../lib/youtube';
import { isNetworkError, retagPending, shareLink } from '../lib/api';
import { getYoutubeUsage } from '../lib/quota';
import {
  EMPTY_STATE,
  collectFeedVideos,
  collectSavedEntries,
  makeEntryFilter,
  mapChannelRow,
  mapVideoStateRows,
  youtubeEntry,
  youtubeSavedItemRow,
} from './entries';
import { IS_DEMO, demoState } from './demo';
import { useNow } from './useNow';

const AppContext = createContext(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}

const DAY_MS = 86_400_000;
const SYNC_EVERY_MS = 10 * 60_000;

function isMissingTable(error) {
  return error?.code === '42P01' || error?.code === 'PGRST205' || /does not exist|could not find the table/i.test(error?.message || '');
}

function usePersist(writer, key, value, enabled) {
  useEffect(() => {
    if (enabled) writer.schedule(key, value);
  }, [writer, key, value, enabled]);
}

/** State container whose ref is always current, so async actions never read stale data. */
function useRefState(initial) {
  const [value, setValue] = useState(initial);
  const ref = useRef(value);
  const update = useCallback((next) => {
    ref.current = typeof next === 'function' ? next(ref.current) : next;
    setValue(ref.current);
  }, []);
  return [value, update, ref];
}

const readYoutubeKey = () => readJSON(LEGACY_KEYS.apiKeys, null)?.youtube || import.meta.env.VITE_YOUTUBE_API_KEY || '';

export function AppProvider({ user, children }) {
  const userId = user.id;
  const demo = IS_DEMO;
  const key = useCallback((name) => userKey(userId, name), [userId]);
  const [seed] = useState(() => (demo ? demoState() : null));

  // ---------------------------------------------------------------- data state
  const [channels, updateChannels, channelsRef] = useRefState(() => seed?.channels ?? readJSON(key('channels'), []));
  const [categories, updateCategories] = useRefState(() => seed?.categories ?? readJSON(key('categories'), []));
  const [videoStates, updateVideoStates, videoStatesRef] = useRefState(() => seed?.videoStates ?? readJSON(key('videoStates'), {}));
  const [savedItems, updateSavedItems, savedItemsRef] = useRefState(() => seed?.savedItems ?? readJSON(key('savedItems'), []));

  const [loaded, setLoaded] = useState(() => demo || readJSON(key('channels'), null) !== null);
  const [syncing, setSyncing] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [pendingWrites, setPendingWrites] = useState(0);
  const [savedItemsReady, setSavedItemsReady] = useState(true);
  const [youtubeKey, setYoutubeKey] = useState(readYoutubeKey);
  const [youtubeUsage, setYoutubeUsage] = useState(getYoutubeUsage);
  const youtubeKeyRef = useRef(youtubeKey);

  // Local cache: debounced, but written right away when the page is hidden or closed.
  const [cacheWriter] = useState(() => createDebouncedWriter());
  usePersist(cacheWriter, key('channels'), channels, !demo);
  usePersist(cacheWriter, key('categories'), categories, !demo);
  usePersist(cacheWriter, key('videoStates'), videoStates, !demo);
  usePersist(cacheWriter, key('savedItems'), savedItems, !demo);
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') cacheWriter.flush();
    };
    window.addEventListener('pagehide', cacheWriter.flush);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('pagehide', cacheWriter.flush);
      document.removeEventListener('visibilitychange', onHidden);
      cacheWriter.flush();
    };
  }, [cacheWriter]);

  // ------------------------------------------------------------------ UI state
  const [ui, setUi] = useState(() => ({
    search: '',
    duration: 'ALL', // ALL | SHORT | LONG
    source: 'all', // all | youtube | web | instagram
    soloChannelIds: [],
    soloCategoryIds: [],
    tagFilter: [],
    savedOpen: readJSON(key('ui'), { savedOpen: true }).savedOpen !== false,
  }));
  const patchUi = useCallback((patch) => setUi((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) })), []);
  useEffect(() => {
    if (!demo) writeJSON(key('ui'), { savedOpen: ui.savedOpen });
  }, [demo, key, ui.savedOpen]);

  // Old v1 cache: only used to find titles/thumbnails of videos saved by hand.
  const legacyById = useMemo(() => {
    const list = readJSON(LEGACY_KEYS.videosCache, []);
    return new Map((Array.isArray(list) ? list : []).filter((v) => v?.id).map((v) => [v.id, v]));
  }, []);

  // ------------------------------------------------------------------- outbox
  const shareResultHandlerRef = useRef(null);
  const outbox = useMemo(
    () =>
      createOutbox({
        storageKey: userKey(userId, 'outbox'),
        disabled: demo,
        onApplied: (op, result) => {
          if (op.type === 'share' && result) {
            shareResultHandlerRef.current?.(result);
            toast.success(result.message || 'Synced');
          }
        },
        onDropped: (op, error) => {
          toast.error(op.type === 'share' ? `Couldn't save a link: ${error.message}` : "A change couldn't be saved", {
            description: op.type === 'share' ? op.input : error.message,
          });
        },
      }),
    [userId, demo],
  );

  useEffect(() => {
    setPendingWrites(outbox.size());
    return outbox.subscribe(setPendingWrites);
  }, [outbox]);

  // Coming back to the tab (or unlocking the phone) is a good moment to send
  // anything still queued.
  useEffect(() => {
    outbox.start();
    const onVisible = () => {
      if (document.visibilityState === 'visible') outbox.flush();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      outbox.stop();
    };
  }, [outbox]);

  // --------------------------------------------------------------- sync feed
  const syncingRef = useRef(false);
  const syncFeed = useCallback(
    async ({ force = false } = {}) => {
      if (demo || syncingRef.current || !navigator.onLine) return;
      const apiKey = youtubeKeyRef.current;
      if (!apiKey) return;
      syncingRef.current = true;
      setSyncing(true);
      try {
        const hourStart = new Date();
        hourStart.setMinutes(0, 0, 0);
        let hitQuota = false;
        let synced = 0;
        for (const channel of channelsRef.current) {
          if (!channel.visible || !channel.uploadsPlaylistId) continue;
          const last = channel.lastSyncedAt ? Date.parse(channel.lastSyncedAt) : 0;
          const stale = force || last < hourStart.getTime() || channel.cachedVideos.length === 0;
          if (!stale) continue;
          try {
            const current = channelsRef.current.find((c) => c.id === channel.id) || channel;
            const latest = await fetchLatestUploads(apiKey, current.uploadsPlaylistId, current.cachedVideos);
            const latestIds = new Set(latest.map((v) => v.id));
            const merged = [...latest, ...current.cachedVideos.filter((v) => !latestIds.has(v.id))];
            const syncedAt = new Date().toISOString();
            updateChannels((prev) =>
              prev.map((c) => (c.id === channel.id ? { ...c, cachedVideos: merged, lastSyncedAt: syncedAt } : c)),
            );
            const { error } = await supabase
              .from('channels')
              .update({ cached_videos: merged, last_synced_at: syncedAt })
              .eq('id', channel.id)
              .eq('user_id', userId);
            if (error) console.warn('[sync] could not store cache for', channel.name, error.message);
            synced += 1;
          } catch (error) {
            if (error instanceof QuotaExceededError) {
              hitQuota = true;
              break;
            }
            console.error(`[sync] ${channel.name}:`, error);
          }
        }
        setQuotaExceeded(hitQuota);
        if (force && !hitQuota) toast.success(synced ? `Feed refreshed (${synced} channel${synced === 1 ? '' : 's'})` : 'Feed is up to date');
      } finally {
        syncingRef.current = false;
        setSyncing(false);
      }
    },
    [demo, userId, channelsRef, updateChannels],
  );

  // ------------------------------------------------------------------ refresh
  const backfilledRef = useRef(false);
  const retaggedRef = useRef(false);

  const backfillLegacySaves = useCallback(async () => {
    if (demo || backfilledRef.current) return;
    backfilledRef.current = true;
    const have = new Set(savedItemsRef.current.filter((i) => i.video_id).map((i) => i.video_id));
    const feedById = new Map(collectFeedVideos(channelsRef.current).map((v) => [v.id, v]));
    const rows = [];
    for (const [videoId, state] of Object.entries(videoStatesRef.current)) {
      if (!state.saved || state.deleted || have.has(videoId)) continue;
      const video = feedById.get(videoId) || legacyById.get(videoId);
      if (!video) continue;
      rows.push(
        youtubeSavedItemRow({
          userId,
          entry: youtubeEntry(videoId, video, state),
          savedAt: state.lastUpdated ? new Date(state.lastUpdated).toISOString() : undefined,
        }),
      );
    }
    if (!rows.length) return;
    const { data, error } = await supabase
      .from('saved_items')
      .upsert(rows, { onConflict: 'user_id,normalized_url', ignoreDuplicates: true })
      .select();
    if (error) {
      console.warn('[backfill] saved videos not copied yet:', error.message);
      backfilledRef.current = false;
      return;
    }
    if (data?.length) {
      const ids = new Set(data.map((row) => row.id));
      updateSavedItems((prev) => [...data, ...prev.filter((row) => !ids.has(row.id))]);
    }
  }, [demo, userId, legacyById, channelsRef, savedItemsRef, videoStatesRef, updateSavedItems]);

  const mergeTagResults = useCallback(
    (items = []) => {
      if (!items.length) return;
      const byId = new Map(items.map((i) => [i.id, i]));
      updateSavedItems((prev) =>
        prev.map((row) => (byId.has(row.id) ? { ...row, tags: byId.get(row.id).tags ?? row.tags, tags_status: byId.get(row.id).tags_status ?? row.tags_status } : row)),
      );
    },
    [updateSavedItems],
  );

  const retagOnce = useCallback(async () => {
    if (demo || retaggedRef.current) return;
    if (!savedItemsRef.current.some((i) => i.tags_status === 'pending')) return;
    retaggedRef.current = true;
    try {
      const result = await retagPending();
      mergeTagResults(result.items);
    } catch (error) {
      console.info('[retag] skipped:', error.message);
    }
  }, [demo, savedItemsRef, mergeTagResults]);

  const refresh = useCallback(async () => {
    if (demo || !navigator.onLine) return;
    // Opened from the stored session while its token can't be refreshed: reads
    // would run as anon and come back empty, wiping the local cache. Wait.
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return;
    await outbox.flush();
    const changesBefore = outbox.changeCount();
    const [cats, chans, states, items] = await Promise.all([
      supabase.from('categories').select('*').order('name'),
      supabase.from('channels').select('*'),
      supabase.from('video_metadata').select('video_id, seen, saved, deleted, notes, custom_title, last_updated'),
      supabase.from('saved_items').select('*').order('saved_at', { ascending: false }),
    ]);
    if ([cats, chans, states].some((r) => r.error && isNetworkError(r.error))) return;

    // Don't overwrite local changes still waiting to be sent, or made while this
    // pull was in flight (the server answer predates them).
    const clean = outbox.size() === 0 && outbox.changeCount() === changesBefore;
    if (!cats.error && clean) updateCategories(cats.data || []);
    else if (cats.error) console.error('[refresh] categories', cats.error);
    if (!chans.error && clean) updateChannels((chans.data || []).map(mapChannelRow));
    else if (chans.error) console.error('[refresh] channels', chans.error);
    if (!states.error && clean) updateVideoStates(mapVideoStateRows(states.data || []));
    else if (states.error) console.error('[refresh] video_metadata', states.error);

    if (items.error) {
      if (isMissingTable(items.error)) setSavedItemsReady(false);
      else console.error('[refresh] saved_items', items.error);
    } else {
      setSavedItemsReady(true);
      if (clean) updateSavedItems(items.data || []);
    }
    setLoaded(true);

    if (!items.error) {
      await backfillLegacySaves();
      retagOnce();
    }
  }, [demo, outbox, updateCategories, updateChannels, updateVideoStates, updateSavedItems, backfillLegacySaves, retagOnce]);

  // First load: cached data is already on screen; refresh from Supabase, then sync.
  useEffect(() => {
    let cancelled = false;
    refresh().then(() => {
      if (!cancelled) syncFeed();
    });
    return () => {
      cancelled = true;
    };
  }, [refresh, syncFeed]);

  useEffect(() => {
    if (demo) return undefined;
    const id = setInterval(() => syncFeed(), SYNC_EVERY_MS);
    return () => clearInterval(id);
  }, [demo, syncFeed]);

  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      refresh().then(() => syncFeed());
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [refresh, syncFeed]);

  useEffect(() => {
    const onQuota = () => setYoutubeUsage(getYoutubeUsage());
    window.addEventListener('bt:quota', onQuota);
    return () => window.removeEventListener('bt:quota', onQuota);
  }, []);

  // ------------------------------------------------------------ video actions
  const commitVideoState = useCallback(
    (videoId, patch) => {
      const next = { ...EMPTY_STATE, ...videoStatesRef.current[videoId], ...patch, lastUpdated: Date.now() };
      updateVideoStates((prev) => ({ ...prev, [videoId]: next }));
      outbox.enqueue({
        type: 'upsert',
        table: 'video_metadata',
        values: {
          video_id: videoId,
          user_id: userId,
          seen: next.seen,
          saved: next.saved,
          deleted: next.deleted,
          notes: next.notes || null,
          custom_title: next.customTitle || null,
          last_updated: new Date(next.lastUpdated).toISOString(),
        },
      });
      return next;
    },
    [outbox, userId, videoStatesRef, updateVideoStates],
  );

  const toggleSeen = useCallback((entry) => commitVideoState(entry.videoId, { seen: !entry.seen }), [commitVideoState]);
  const markSeen = useCallback(
    (entry) => {
      if (entry.kind === 'youtube' && !videoStatesRef.current[entry.videoId]?.seen) commitVideoState(entry.videoId, { seen: true });
    },
    [commitVideoState, videoStatesRef],
  );
  const toggleBin = useCallback((entry) => commitVideoState(entry.videoId, { deleted: !entry.deleted }), [commitVideoState]);

  const putSavedItem = useCallback(
    (row) => {
      updateSavedItems((prev) => [row, ...prev.filter((r) => r.id !== row.id && r.normalized_url !== row.normalized_url)]);
      outbox.enqueue({ type: 'upsert', table: 'saved_items', values: row });
    },
    [outbox, updateSavedItems],
  );

  const saveVideo = useCallback(
    (entry, restoreRow) => {
      commitVideoState(entry.videoId, { saved: true, deleted: false });
      if (savedItemsReady && !savedItemsRef.current.some((r) => r.video_id === entry.videoId)) {
        putSavedItem(restoreRow || youtubeSavedItemRow({ userId, entry }));
      }
      patchUi({ savedOpen: true });
    },
    [commitVideoState, savedItemsReady, savedItemsRef, putSavedItem, userId, patchUi],
  );

  const unsaveVideo = useCallback(
    (entry) => {
      commitVideoState(entry.videoId, { saved: false });
      const row = savedItemsRef.current.find((r) => r.video_id === entry.videoId);
      if (row) {
        updateSavedItems((prev) => prev.filter((r) => r.video_id !== entry.videoId));
        outbox.enqueue({ type: 'delete', table: 'saved_items', match: { user_id: userId, video_id: entry.videoId } });
      }
      return row || null;
    },
    [commitVideoState, savedItemsRef, updateSavedItems, outbox, userId],
  );

  const removeLink = useCallback(
    (entry) => {
      const row = savedItemsRef.current.find((r) => r.id === entry.itemId);
      if (!row) return null;
      updateSavedItems((prev) => prev.filter((r) => r.id !== entry.itemId));
      outbox.enqueue({ type: 'delete', table: 'saved_items', match: { id: entry.itemId, user_id: userId } });
      return row;
    },
    [savedItemsRef, updateSavedItems, outbox, userId],
  );

  /** Unsave a video or remove a link, with an Undo toast. */
  const unsave = useCallback(
    (entry) => {
      if (entry.kind === 'youtube') {
        const row = unsaveVideo(entry);
        toast('Removed from Saved', {
          description: entry.title,
          action: { label: 'Undo', onClick: () => saveVideo(entry, row || undefined) },
        });
      } else {
        const row = removeLink(entry);
        if (!row) return;
        toast('Removed from Saved', {
          description: entry.title,
          action: { label: 'Undo', onClick: () => putSavedItem(row) },
        });
      }
    },
    [unsaveVideo, removeLink, saveVideo, putSavedItem],
  );

  const patchSavedItem = useCallback(
    (itemId, values) => {
      updateSavedItems((prev) => prev.map((r) => (r.id === itemId ? { ...r, ...values } : r)));
      outbox.enqueue({ type: 'update', table: 'saved_items', values, match: { id: itemId, user_id: userId } });
    },
    [updateSavedItems, outbox, userId],
  );

  const setNote = useCallback(
    (entry, text) => {
      if (entry.kind === 'youtube') commitVideoState(entry.videoId, { notes: text });
      else if (entry.itemId) patchSavedItem(entry.itemId, { note: text || null });
    },
    [commitVideoState, patchSavedItem],
  );

  const rename = useCallback(
    (entry, title) => {
      const clean = title?.trim() || null;
      if (entry.kind === 'youtube') commitVideoState(entry.videoId, { customTitle: clean && clean !== entry.originalTitle ? clean : null });
      else if (entry.itemId && clean) patchSavedItem(entry.itemId, { title: clean });
    },
    [commitVideoState, patchSavedItem],
  );

  // -------------------------------------------------------- links (share API)
  const mergeShareResult = useCallback(
    (result) => {
      if (result?.item) {
        const row = result.item;
        updateSavedItems((prev) => [row, ...prev.filter((r) => r.id !== row.id && r.normalized_url !== row.normalized_url)]);
        if (row.source_type === 'youtube' && row.video_id) {
          updateVideoStates((prev) => ({
            ...prev,
            [row.video_id]: { ...EMPTY_STATE, ...prev[row.video_id], saved: true, deleted: false, lastUpdated: Date.now() },
          }));
        }
        patchUi({ savedOpen: true });
      }
      if (result?.channel) {
        const channel = mapChannelRow(result.channel);
        updateChannels((prev) => (prev.some((c) => c.id === channel.id) ? prev : [...prev, channel]));
        setTimeout(() => syncFeed(), 0);
      }
    },
    [updateSavedItems, updateVideoStates, updateChannels, patchUi, syncFeed],
  );
  useEffect(() => {
    shareResultHandlerRef.current = mergeShareResult;
  }, [mergeShareResult]);

  const inspectLink = useCallback(async (input) => {
    if (demo) {
      return { ok: true, type: /youtu/.test(input) ? 'youtube_video' : 'web', title: input, options: /youtu/.test(input) ? ['Save video', 'Follow channel', 'Both'] : ['Save page'], message: 'Demo' };
    }
    return shareLink({ input, action: 'inspect' });
  }, [demo]);

  const saveLink = useCallback(
    async ({ input, action, note }) => {
      if (demo) {
        const row = {
          id: crypto.randomUUID(),
          source_type: 'web',
          url: input,
          normalized_url: input,
          title: input,
          site_name: 'Demo',
          tags: [],
          tags_status: 'done',
          saved_at: new Date().toISOString(),
        };
        mergeShareResult({ item: row });
        return { ok: true, message: `Saved: ${input}` };
      }
      const queue = () => {
        outbox.enqueue({ type: 'share', input, action, note });
        return { ok: true, queued: true, message: "You're offline. Saved for later and it will sync automatically." };
      };
      if (!navigator.onLine) return queue();
      try {
        const result = await shareLink({ input, action, note });
        mergeShareResult(result);
        return result;
      } catch (error) {
        if (isNetworkError(error)) return queue();
        throw error;
      }
    },
    [demo, outbox, mergeShareResult],
  );

  const retagAll = useCallback(async () => {
    let processed = 0;
    for (let round = 0; round < 10; round += 1) {
      const result = await retagPending({ includeFailed: true });
      mergeTagResults(result.items);
      processed += result.processed || 0;
      if (!result.remaining || !result.processed) return { processed, remaining: result.remaining || 0 };
    }
    return { processed, remaining: null };
  }, [mergeTagResults]);

  // --------------------------------------------------- channels & categories
  const removeChannel = useCallback(
    (channelId) => {
      updateChannels((prev) => prev.filter((c) => c.id !== channelId));
      patchUi((prev) => ({ soloChannelIds: prev.soloChannelIds.filter((id) => id !== channelId) }));
      outbox.enqueue({ type: 'delete', table: 'channels', match: { id: channelId, user_id: userId } });
    },
    [updateChannels, patchUi, outbox, userId],
  );

  const setChannelCategory = useCallback(
    (channelId, categoryId) => {
      updateChannels((prev) => prev.map((c) => (c.id === channelId ? { ...c, categoryId } : c)));
      outbox.enqueue({ type: 'update', table: 'channels', values: { category_id: categoryId }, match: { id: channelId, user_id: userId } });
    },
    [updateChannels, outbox, userId],
  );

  const addCategory = useCallback(
    async (name) => {
      const clean = name.trim();
      if (!clean) throw new Error('Give the category a name');
      if (categories.some((c) => c.name.toLowerCase() === clean.toLowerCase())) throw new Error('That category already exists');
      if (demo) {
        const row = { id: crypto.randomUUID(), name: clean };
        updateCategories((prev) => [...prev, row].sort((a, b) => a.name.localeCompare(b.name)));
        return row;
      }
      if (!navigator.onLine) throw new Error('You need a connection to create a category');
      const { data, error } = await supabase.from('categories').insert([{ name: clean, user_id: userId }]).select().single();
      if (error) throw new Error(error.message);
      updateCategories((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      return data;
    },
    [categories, demo, userId, updateCategories],
  );

  const deleteCategory = useCallback(
    (categoryId) => {
      updateCategories((prev) => prev.filter((c) => c.id !== categoryId));
      updateChannels((prev) => prev.map((c) => (c.categoryId === categoryId ? { ...c, categoryId: null } : c)));
      patchUi((prev) => ({ soloCategoryIds: prev.soloCategoryIds.filter((id) => id !== categoryId) }));
      outbox.enqueue({ type: 'update', table: 'channels', values: { category_id: null }, match: { category_id: categoryId, user_id: userId } });
      outbox.enqueue({ type: 'delete', table: 'categories', match: { id: categoryId, user_id: userId } });
    },
    [updateCategories, updateChannels, patchUi, outbox, userId],
  );

  const toggleSoloChannel = useCallback(
    (id) =>
      patchUi((prev) => ({
        soloChannelIds: prev.soloChannelIds.includes(id) ? prev.soloChannelIds.filter((x) => x !== id) : [...prev.soloChannelIds, id],
      })),
    [patchUi],
  );
  const toggleSoloCategory = useCallback(
    (id) =>
      patchUi((prev) => ({
        soloCategoryIds: prev.soloCategoryIds.includes(id) ? prev.soloCategoryIds.filter((x) => x !== id) : [...prev.soloCategoryIds, id],
      })),
    [patchUi],
  );
  const clearSolo = useCallback(() => patchUi({ soloChannelIds: [], soloCategoryIds: [] }), [patchUi]);

  const saveYoutubeKey = useCallback((value) => {
    const clean = value.trim();
    const stored = readJSON(LEGACY_KEYS.apiKeys, {}) || {};
    writeJSON(LEGACY_KEYS.apiKeys, { ...stored, youtube: clean });
    youtubeKeyRef.current = clean || import.meta.env.VITE_YOUTUBE_API_KEY || '';
    setYoutubeKey(youtubeKeyRef.current);
  }, []);

  const signOut = useCallback(async () => {
    if (demo) return;
    const { error } = navigator.onLine ? await supabase.auth.signOut() : { error: new Error('offline') };
    if (error) {
      // Couldn't reach the auth server: sign out on this device.
      forgetStoredSession();
      window.location.assign('/login');
    }
  }, [demo]);

  // ------------------------------------------------------------- derivations
  const now = useNow();

  const feedVideos = useMemo(() => collectFeedVideos(channels), [channels]);
  const feedById = useMemo(() => new Map(feedVideos.map((v) => [v.id, v])), [feedVideos]);
  const channelsById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const youtubeItemsByVideo = useMemo(
    () => new Map(savedItems.filter((r) => r.source_type === 'youtube' && r.video_id).map((r) => [r.video_id, r])),
    [savedItems],
  );

  const feedEntries = useMemo(
    () => feedVideos.map((v) => youtubeEntry(v.id, v, videoStates[v.id] || EMPTY_STATE, youtubeItemsByVideo.get(v.id))),
    [feedVideos, videoStates, youtubeItemsByVideo],
  );

  const savedEntries = useMemo(
    () => collectSavedEntries({ videoStates, savedItems, feedById, legacyById }),
    [videoStates, savedItems, feedById, legacyById],
  );

  const columns = useMemo(() => {
    const dayStart = startOfDay(now).getTime();
    const weekStart = now - 7 * DAY_MS;
    const passes = makeEntryFilter({ ...ui, channelsById });
    const today = [];
    const bin = [];
    const past = [];
    for (const entry of feedEntries) {
      if (entry.saved) continue;
      const t = Date.parse(entry.publishedAt);
      if (Number.isNaN(t) || t < weekStart) continue;
      if (!passes(entry)) continue;
      if (t >= dayStart) (entry.deleted ? bin : today).push(entry);
      else if (!entry.deleted) past.push(entry);
    }
    const saved = savedEntries.filter(
      (entry) => passes(entry) && (!ui.tagFilter.length || ui.tagFilter.some((tag) => entry.tags.includes(tag))),
    );
    return { today, bin, past, saved };
  }, [feedEntries, savedEntries, ui, channelsById, now]);

  const channelStats = useMemo(() => {
    const dayStart = startOfDay(now).getTime();
    const weekStart = now - 7 * DAY_MS;
    const stats = {};
    for (const entry of feedEntries) {
      if (entry.seen || entry.deleted || !entry.channelId) continue;
      const t = Date.parse(entry.publishedAt);
      const s = (stats[entry.channelId] ||= { today: 0, week: 0 });
      if (t >= dayStart) s.today += 1;
      else if (t >= weekStart) s.week += 1;
    }
    return stats;
  }, [feedEntries, now]);

  const savedTags = useMemo(() => {
    const counts = new Map();
    for (const entry of savedEntries) for (const tag of entry.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag, count]) => ({ tag, count }));
  }, [savedEntries]);

  const entryByKey = useMemo(() => {
    const map = new Map();
    for (const entry of feedEntries) map.set(entry.key, entry);
    for (const entry of savedEntries) map.set(entry.key, entry);
    return map;
  }, [feedEntries, savedEntries]);

  const value = useMemo(
    () => ({
      user,
      demo,
      // data
      channels,
      categories,
      channelsById,
      columns,
      channelStats,
      savedCount: savedEntries.length,
      savedTags,
      entryByKey,
      // status
      loaded,
      syncing,
      online,
      pendingWrites,
      quotaExceeded,
      savedItemsReady,
      youtubeKey,
      youtubeUsage,
      // ui
      ui,
      patchUi,
      toggleSoloChannel,
      toggleSoloCategory,
      clearSolo,
      // actions
      refresh,
      syncFeed,
      toggleSeen,
      markSeen,
      toggleBin,
      saveVideo,
      unsave,
      setNote,
      rename,
      inspectLink,
      saveLink,
      retagAll,
      removeChannel,
      setChannelCategory,
      addCategory,
      deleteCategory,
      saveYoutubeKey,
      signOut,
    }),
    [
      user, demo, channels, categories, channelsById, columns, channelStats, savedEntries.length, savedTags, entryByKey,
      loaded, syncing, online, pendingWrites, quotaExceeded, savedItemsReady, youtubeKey, youtubeUsage,
      ui, patchUi, toggleSoloChannel, toggleSoloCategory, clearSolo,
      refresh, syncFeed, toggleSeen, markSeen, toggleBin, saveVideo, unsave, setNote, rename, inspectLink, saveLink, retagAll,
      removeChannel, setChannelCategory, addCategory, deleteCategory, saveYoutubeKey, signOut,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
