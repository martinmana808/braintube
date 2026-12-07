// Data access for the share/retag functions. Every method takes the
// authenticated userId and filters by it (the server reads and writes all
// users' rows, so this is what keeps them apart).

import { insertSql, updateSql } from './sql.js';

const CHANNEL_COLUMNS = 'id, user_id, name, thumbnail, uploads_playlist_id, category_id, visible, last_synced_at';
const VIDEO_META_COLUMNS = 'video_id, user_id, seen, saved, deleted, notes';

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

/** Runs a query and turns Postgres errors into ours. */
export function runner(query) {
  return async (text, values) => {
    try {
      return await query(text, values);
    } catch (error) {
      if (error?.code === UNIQUE_VIOLATION) throw new DuplicateError(error.message);
      const wrapped = new Error(`Database error: ${error?.message}`);
      wrapped.code = error?.code;
      throw wrapped;
    }
  };
}

/** createDb(query) where query(sql, params) -> rows. */
export function createDb(query) {
  const run = runner(query);
  const first = async (statement) => (await run(statement.text, statement.values))[0] ?? null;
  const single = async (statement, what) => {
    const row = await first(statement);
    if (!row) throw new NotFoundError(`${what} not found`);
    return row;
  };

  return {
    async findSavedItem(userId, normalizedUrl) {
      return first({ text: 'select * from saved_items where user_id = $1 and normalized_url = $2', values: [userId, normalizedUrl] });
    },

    async insertSavedItem(userId, row) {
      return first(insertSql('saved_items', row, { userId }));
    },

    async updateSavedItem(userId, id, patch) {
      return single(updateSql('saved_items', patch, { id }, { userId }), 'Saved item');
    },

    async listTagCandidates(userId, limit, statuses = ['pending']) {
      return run(
        'select * from saved_items where user_id = $1 and tags_status = any($2::text[]) order by saved_at desc limit $3',
        [userId, statuses, limit],
      );
    },

    async countTagCandidates(userId, statuses = ['pending']) {
      const rows = await run('select count(*)::int as n from saved_items where user_id = $1 and tags_status = any($2::text[])', [
        userId,
        statuses,
      ]);
      return rows[0]?.n || 0;
    },

    async getVideoMeta(userId, videoId) {
      return first({
        text: `select ${VIDEO_META_COLUMNS} from video_metadata where user_id = $1 and video_id = $2`,
        values: [userId, videoId],
      });
    },

    async insertVideoMeta(userId, row) {
      return first(insertSql('video_metadata', row, { userId, returning: VIDEO_META_COLUMNS }));
    },

    async updateVideoMeta(userId, videoId, patch) {
      return single(updateSql('video_metadata', patch, { video_id: videoId }, { userId, returning: VIDEO_META_COLUMNS }), 'Video');
    },

    async findChannel(userId, channelId) {
      return first({ text: `select ${CHANNEL_COLUMNS} from channels where user_id = $1 and id = $2`, values: [userId, channelId] });
    },

    async insertChannel(userId, row) {
      return first(insertSql('channels', row, { userId, returning: CHANNEL_COLUMNS }));
    },
  };
}

