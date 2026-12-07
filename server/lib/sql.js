// Tiny SQL builders for the app's tables. Table and column names only ever
// come from TABLES below (never from a request), and every value is sent as a
// query parameter, so nothing a client sends is pasted into the SQL text.
// Every statement is scoped to one user: user_id is always set or matched here.

/** Column types of the app tables. user_id is left out on purpose: it always comes from auth. */
export const TABLES = {
  categories: {
    id: 'text',
    name: 'text',
    created_at: 'timestamptz',
  },
  channels: {
    id: 'text',
    name: 'text',
    thumbnail: 'text',
    uploads_playlist_id: 'text',
    category_id: 'text',
    visible: 'bool',
    cached_videos: 'jsonb',
    last_synced_at: 'timestamptz',
    created_at: 'timestamptz',
  },
  video_metadata: {
    video_id: 'text',
    seen: 'bool',
    saved: 'bool',
    deleted: 'bool',
    notes: 'text',
    custom_title: 'text',
    last_updated: 'timestamptz',
  },
  saved_items: {
    id: 'uuid',
    source_type: 'text',
    url: 'text',
    normalized_url: 'text',
    title: 'text',
    description: 'text',
    thumbnail_url: 'text',
    site_name: 'text',
    tags: 'text[]',
    tags_status: 'text',
    note: 'text',
    saved_at: 'timestamptz',
    updated_at: 'timestamptz',
    video_id: 'text',
    channel_id: 'text',
    channel_title: 'text',
    duration: 'text',
    published_at: 'timestamptz',
  },
  share_tokens: {
    id: 'uuid',
    token_hash: 'text',
    label: 'text',
    created_at: 'timestamptz',
    last_used_at: 'timestamptz',
    revoked_at: 'timestamptz',
  },
};

export class BadRequestError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BadRequestError';
  }
}

const q = (name) => `"${name}"`;
const CASTS = { jsonb: '::jsonb', 'text[]': '::text[]' };

/** JS value -> query parameter. jsonb goes as JSON text (pg would turn an array into a Postgres array). */
function encode(type, value) {
  if (value === undefined || value === null) return null;
  if (type === 'jsonb') return JSON.stringify(value);
  return value;
}

function checkColumns(table, columns, allowed) {
  const types = TABLES[table];
  for (const column of columns) {
    if (!(column in types) || (allowed && !allowed.includes(column))) {
      throw new BadRequestError(`Unknown or read-only column: ${table}.${column}`);
    }
  }
}

class Params {
  values = [];
  add(type, value) {
    this.values.push(encode(type, value));
    return `$${this.values.length}${CASTS[type] || ''}`;
  }
}

const columnsOf = (rows) => [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((c) => c !== 'user_id');

/**
 * INSERT rows (one object or an array) for userId.
 * onConflict: undefined (a duplicate is an error) or { target: [...columns], action: 'nothing' | 'update' }.
 * 'update' overwrites the given columns, but only on the user's own row.
 */
export function insertSql(table, rows, { userId, allowed, onConflict, returning = '*' } = {}) {
  const list = Array.isArray(rows) ? rows : [rows];
  if (!list.length) throw new BadRequestError('Nothing to insert');
  if (list.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) throw new BadRequestError('Rows must be objects');
  const types = TABLES[table];
  const columns = columnsOf(list);
  checkColumns(table, columns, allowed);

  const params = new Params();
  const userParam = params.add('text', userId);
  const tuples = list.map(
    (row) => `(${[userParam, ...columns.map((c) => (row[c] === undefined ? 'default' : params.add(types[c], row[c])))].join(', ')})`,
  );
  let sql = `insert into ${q(table)} (user_id, ${columns.map(q).join(', ')}) values ${tuples.join(', ')}`;

  if (onConflict) {
    const target = onConflict.target.map(q).join(', ');
    const updatable = columns.filter((c) => !onConflict.target.includes(c));
    if (onConflict.action === 'update' && updatable.length) {
      const sets = updatable.map((c) => `${q(c)} = excluded.${q(c)}`).join(', ');
      sql += ` on conflict (${target}) do update set ${sets} where ${q(table)}.user_id = excluded.user_id`;
    } else {
      sql += ` on conflict (${target}) do nothing`;
    }
  }
  return { text: `${sql} returning ${returning}`, values: params.values };
}

function whereSql(table, match, params, userId, matchable) {
  const entries = Object.entries(match || {}).filter(([column]) => column !== 'user_id');
  if (!entries.length) throw new BadRequestError('A match is required');
  checkColumns(table, entries.map(([column]) => column), matchable);
  const types = TABLES[table];
  const parts = [`user_id = ${params.add('text', userId)}`];
  for (const [column, value] of entries) {
    parts.push(value === null ? `${q(column)} is null` : `${q(column)} = ${params.add(types[column], value)}`);
  }
  return parts.join(' and ');
}

/** UPDATE the user's rows that match. */
export function updateSql(table, values, match, { userId, allowed, matchable, returning = '*' } = {}) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new BadRequestError('Values must be an object');
  const columns = Object.keys(values).filter((c) => c !== 'user_id');
  if (!columns.length) throw new BadRequestError('Nothing to update');
  checkColumns(table, columns, allowed);
  const types = TABLES[table];
  const params = new Params();
  const sets = columns.map((c) => `${q(c)} = ${params.add(types[c], values[c])}`).join(', ');
  const where = whereSql(table, match, params, userId, matchable);
  return { text: `update ${q(table)} set ${sets} where ${where} returning ${returning}`, values: params.values };
}

/** DELETE the user's rows that match. */
export function deleteSql(table, match, { userId, matchable, returning = '*' } = {}) {
  const params = new Params();
  const where = whereSql(table, match, params, userId, matchable);
  return { text: `delete from ${q(table)} where ${where} returning ${returning}`, values: params.values };
}
