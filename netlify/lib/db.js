// Data access for the share/retag functions. Every method takes the
// authenticated userId and filters by it: the admin client bypasses RLS.

const CHANNEL_COLUMNS = 'id,user_id,name,thumbnail,uploads_playlist_id,category_id,visible,last_synced_at';
const VIDEO_META_COLUMNS = 'video_id,user_id,seen,saved,deleted,notes';

const UNIQUE_VIOLATION = '23505';

export class DuplicateError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DuplicateError';
  }
}

/** The row isn't there (any more), e.g. deleted by the user while a function was running. */
export class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
  }
}

const NO_ROWS = 'PGRST116'; // .single() matched zero rows

const unwrap = ({ data, error }) => {
  if (error) {
    if (error.code === UNIQUE_VIOLATION) throw new DuplicateError(error.message);
    if (error.code === NO_ROWS) throw new NotFoundError(error.message);
    const wrapped = new Error(`Database error: ${error.message}`);
    wrapped.code = error.code;
    throw wrapped;
  }
  return data;
};

export function createDb(admin) {
  return {
    async findSavedItem(userId, normalizedUrl) {
      return unwrap(
        await admin.from('saved_items').select('*').eq('user_id', userId).eq('normalized_url', normalizedUrl).maybeSingle(),
      );
    },

    async insertSavedItem(userId, row) {
      return unwrap(await admin.from('saved_items').insert({ ...row, user_id: userId }).select('*').single());
    },

    async updateSavedItem(userId, id, patch) {
      return unwrap(
        await admin.from('saved_items').update(patch).eq('user_id', userId).eq('id', id).select('*').single(),
      );
    },

    async listTagCandidates(userId, limit, statuses = ['pending']) {
      return unwrap(
        await admin
          .from('saved_items')
          .select('*')
          .eq('user_id', userId)
          .in('tags_status', statuses)
          .order('saved_at', { ascending: false })
          .limit(limit),
      );
    },

    async countTagCandidates(userId, statuses = ['pending']) {
      const { count, error } = await admin
        .from('saved_items')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .in('tags_status', statuses);
      if (error) throw new Error(`Database error: ${error.message}`);
      return count || 0;
    },

    async getVideoMeta(userId, videoId) {
      return unwrap(
        await admin.from('video_metadata').select(VIDEO_META_COLUMNS).eq('user_id', userId).eq('video_id', videoId).maybeSingle(),
      );
    },

    async insertVideoMeta(userId, row) {
      return unwrap(await admin.from('video_metadata').insert({ ...row, user_id: userId }).select(VIDEO_META_COLUMNS).single());
    },

    async updateVideoMeta(userId, videoId, patch) {
      return unwrap(
        await admin
          .from('video_metadata')
          .update(patch)
          .eq('user_id', userId)
          .eq('video_id', videoId)
          .select(VIDEO_META_COLUMNS)
          .single(),
      );
    },

    async findChannel(userId, channelId) {
      return unwrap(
        await admin.from('channels').select(CHANNEL_COLUMNS).eq('user_id', userId).eq('id', channelId).maybeSingle(),
      );
    },

    async insertChannel(userId, row) {
      return unwrap(await admin.from('channels').insert({ ...row, user_id: userId }).select(CHANNEL_COLUMNS).single());
    },
  };
}
