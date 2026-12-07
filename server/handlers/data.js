// GET/POST /api/data (Vercel entry: api/data.js)
//
// The web app's own reads and writes. Signed-in session cookie only (no share
// tokens). Every statement is scoped to the signed-in user, and only the
// tables, columns and operations listed in ACCESS are allowed: this is what
// row level security did on Supabase.
//
// GET  /api/data                      -> { ok, categories, channels, videoMetadata, savedItems }
// GET  /api/data?table=share_tokens   -> { ok, rows }
// POST /api/data  { type: 'insert' | 'upsert' | 'update' | 'delete', table,
//                   values?, match?, onConflict?: 'a,b', ignoreDuplicates? }
//                                     -> { ok, rows }   (the rows written)

import { buildDeps } from '../lib/deps.js';
import { DuplicateError, runner } from '../lib/db.js';
import { json, normalizeHeaders, parseJsonBody } from '../lib/http.js';
import { BadRequestError, TABLES, deleteSql, insertSql, updateSql } from '../lib/sql.js';

const columns = (table, except = []) => Object.keys(TABLES[table]).filter((c) => !except.includes(c));

const SHARE_TOKEN_FIELDS = 'id, label, created_at, last_used_at, revoked_at';

/**
 * What the app may do, per table.
 *   write:     columns it may set (insert, upsert, update)
 *   match:     columns it may filter updates and deletes by (plus user_id, always)
 *   conflicts: allowed upsert targets ('a,b' as the app sends it -> columns)
 */
export const ACCESS = {
  categories: {
    ops: ['insert', 'update', 'delete'],
    write: ['name'],
    match: ['id'],
  },
  channels: {
    ops: ['update', 'delete'],
    write: ['name', 'thumbnail', 'category_id', 'visible', 'cached_videos', 'last_synced_at'],
    match: ['id', 'category_id'],
  },
  video_metadata: {
    ops: ['upsert', 'update', 'delete'],
    write: columns('video_metadata'),
    match: ['video_id'],
    conflicts: { 'video_id,user_id': ['video_id', 'user_id'], 'user_id,video_id': ['video_id', 'user_id'] },
    defaultConflict: ['video_id', 'user_id'],
  },
  saved_items: {
    ops: ['insert', 'upsert', 'update', 'delete'],
    write: columns('saved_items'),
    match: ['id', 'video_id', 'normalized_url'],
    conflicts: { id: ['id'], 'user_id,normalized_url': ['user_id', 'normalized_url'] },
    defaultConflict: ['id'],
  },
  share_tokens: {
    ops: ['insert', 'update', 'delete'],
    write: { insert: ['token_hash', 'label'], update: ['label', 'revoked_at'] },
    match: ['id'],
    returning: SHARE_TOKEN_FIELDS,
  },
};

const MAX_ROWS = 500;

function statementFor(op, userId) {
  const { type, table } = op;
  const access = Object.hasOwn(ACCESS, table) ? ACCESS[table] : null;
  if (!access) throw new BadRequestError(`Unknown table: ${table}`);
  if (!access.ops.includes(type)) throw new BadRequestError(`${type} is not allowed on ${table}`);
  const allowed = Array.isArray(access.write) ? access.write : access.write?.[type === 'upsert' ? 'insert' : type];
  const returning = access.returning || '*';

  switch (type) {
    case 'insert':
    case 'upsert': {
      const rows = Array.isArray(op.values) ? op.values : [op.values];
      if (rows.length > MAX_ROWS) throw new BadRequestError(`At most ${MAX_ROWS} rows at a time`);
      let onConflict;
      if (type === 'upsert') {
        const target = op.onConflict ? access.conflicts?.[String(op.onConflict).replace(/\s+/g, '')] : access.defaultConflict;
        if (!target) throw new BadRequestError(`Unknown conflict target: ${op.onConflict}`);
        onConflict = { target, action: op.ignoreDuplicates ? 'nothing' : 'update' };
      }
      return insertSql(table, rows, { userId, allowed, onConflict, returning });
    }
    case 'update':
      return updateSql(table, op.values, op.match, { userId, allowed, matchable: access.match, returning });
    case 'delete':
      return deleteSql(table, op.match, { userId, matchable: access.match, returning });
    default:
      throw new BadRequestError(`Unknown operation: ${type}`);
  }
}

async function readAll(run, userId) {
  const [categories, channels, videoMetadata, savedItems] = await Promise.all([
    run('select * from categories where user_id = $1 order by name', [userId]),
    run('select * from channels where user_id = $1', [userId]),
    run('select video_id, seen, saved, deleted, notes, custom_title, last_updated from video_metadata where user_id = $1', [userId]),
    run('select * from saved_items where user_id = $1 order by saved_at desc', [userId]),
  ]);
  return { categories, channels, videoMetadata, savedItems };
}

/** createDataHandler(deps | () => deps). deps: { auth, query, log } */
export function createDataHandler(depsOrFactory) {
  const getDeps = typeof depsOrFactory === 'function' ? depsOrFactory : () => depsOrFactory;

  return async function dataHandler(event) {
    const method = String(event?.httpMethod || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'POST') return json(405, { ok: false, message: 'Use GET or POST' });

    let deps;
    try {
      deps = getDeps();
    } catch (error) {
      console.error('[data] configuration error:', error?.message);
      return json(500, { ok: false, message: 'BrainTube server is not configured' });
    }
    const log = deps.log || console;
    const run = runner(deps.query);

    try {
      const auth = await deps.auth(normalizeHeaders(event.headers), { allowShareTokens: false });
      if (!auth.ok) return json(auth.status, { ok: false, code: auth.status === 401 ? 'NO_SESSION' : undefined, message: auth.message });

      if (method === 'GET') {
        const table = event.queryStringParameters?.table;
        if (!table) return json(200, { ok: true, ...(await readAll(run, auth.userId)) });
        if (table !== 'share_tokens') return json(400, { ok: false, message: `Unknown table: ${table}` });
        const rows = await run(`select ${SHARE_TOKEN_FIELDS} from share_tokens where user_id = $1 order by created_at desc`, [auth.userId]);
        return json(200, { ok: true, rows });
      }

      const body = parseJsonBody(event);
      if (!body.ok) return json(400, { ok: false, message: 'The request body must be JSON' });
      const statement = statementFor(body.value, auth.userId);
      const rows = await run(statement.text, statement.values);
      return json(200, { ok: true, rows });
    } catch (error) {
      if (error instanceof BadRequestError) return json(400, { ok: false, message: error.message });
      if (error instanceof DuplicateError) return json(409, { ok: false, code: 'DUPLICATE', message: 'That already exists' });
      // Bad values (wrong type, failed check): the request will never work.
      if (/^(22|23)/.test(String(error?.code || ''))) return json(400, { ok: false, message: error.message });
      log.error?.('[data] failed:', error?.message);
      return json(500, { ok: false, message: 'Something went wrong. Try again' });
    }
  };
}

export const handler = createDataHandler(() => buildDeps());
