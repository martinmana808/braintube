#!/usr/bin/env node
// One-time copy of BrainTube's data from Supabase to the Neon database.
//
//   npm run copy-from-supabase -- --dry-run   # read + back up only, writes nothing
//   npm run copy-from-supabase                # read + back up + copy into Neon
//
// Needs, in .env or .env.local:
//   VITE_SUPABASE_URL (or SUPABASE_URL)
//   SUPABASE_SERVICE_ROLE_KEY   Supabase → Project Settings → API keys (secret / service_role)
//   DATABASE_URL                from `vercel env pull .env.local`
//
// It only READS Supabase. First it writes everything it read to
// backups/<date>_supabase/ (git-ignored: personal data), then copies it into
// Neon in one transaction. Safe to run again: rows already there are skipped.
// Users keep their Supabase id, so signing in with Google (same email)
// lands on the copied data.

import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import pg from 'pg';
import { withStrictSsl } from '../server/lib/pg.js';

dotenv.config({ path: ['.env.local', '.env'], quiet: true });

const DRY_RUN = process.argv.includes('--dry-run');
const PAGE_SIZE = 1000;

const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!supabaseUrl || !serviceKey) {
  console.error('Missing VITE_SUPABASE_URL (or SUPABASE_URL) and/or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}
if (!DRY_RUN && !databaseUrl) {
  console.error('Missing DATABASE_URL. Run `vercel env pull .env.local` first.');
  process.exit(1);
}

// Legacy keys are JWTs (apikey + Authorization); new sb_secret_ keys go in apikey only.
const headers = { apikey: serviceKey };
if (serviceKey.split('.').length === 3) headers.Authorization = `Bearer ${serviceKey}`;

async function getJson(url) {
  const res = await fetch(url, { headers });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

/** All rows of a table, or null when the table doesn't exist. */
async function readTable(table) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { status, body } = await getJson(`${supabaseUrl}/rest/v1/${table}?select=*&limit=${PAGE_SIZE}&offset=${offset}`);
    if (status === 404 || body?.code === 'PGRST205' || body?.code === '42P01') return null;
    if (status !== 200) throw new Error(`${table}: ${status} ${JSON.stringify(body).slice(0, 200)}`);
    rows.push(...body);
    if (body.length < PAGE_SIZE) return rows;
  }
}

async function readUsers() {
  const users = [];
  for (let page = 1; ; page += 1) {
    const { status, body } = await getJson(`${supabaseUrl}/auth/v1/admin/users?page=${page}&per_page=${PAGE_SIZE}`);
    if (status !== 200) throw new Error(`auth users: ${status} ${JSON.stringify(body).slice(0, 200)}`);
    const list = body.users || [];
    users.push(...list);
    if (list.length < PAGE_SIZE) return users;
  }
}

// ------------------------------------------------------------------ read
const TABLES = ['categories', 'channels', 'video_metadata', 'saved_items', 'share_tokens'];
console.log(`Reading Supabase (${new URL(supabaseUrl).host})…`);
const data = { users: await readUsers() };
for (const table of TABLES) data[table] = await readTable(table);

// ---------------------------------------------------------------- backup
const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
const outDir = path.resolve('backups', `${stamp}_supabase`);
await fs.mkdir(outDir, { recursive: true });
for (const [name, rows] of Object.entries(data)) {
  if (rows) await fs.writeFile(path.join(outDir, `${name}.json`), `${JSON.stringify(rows, null, 2)}\n`);
}
console.log(`Backup written to ${outDir}`);
for (const [name, rows] of Object.entries(data)) console.log(`  ${name.padEnd(16)} ${rows ? `${rows.length} rows` : 'no such table'}`);

if (DRY_RUN) {
  console.log('Dry run: nothing written to Neon.');
  process.exit(0);
}

// ------------------------------------------------------------- converters
const toTime = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return new Date(value).toISOString();
  return value;
};
const toJsonArray = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};
const bool = (value, fallback = false) => (value === null || value === undefined ? fallback : Boolean(value));

// ------------------------------------------------------------------ write
const client = new pg.Client({ connectionString: withStrictSsl(databaseUrl) });
await client.connect();
const counts = {};
const bump = (table, key) => {
  counts[table] ||= { copied: 0, skipped: 0 };
  counts[table][key] += 1;
};
async function insert(table, row, conflict = 'do nothing') {
  const columns = Object.keys(row);
  const params = columns.map((_, i) => `$${i + 1}`);
  const sql = `insert into ${table} (${columns.map((c) => `"${c}"`).join(', ')}) values (${params.join(', ')}) on conflict ${conflict} returning 1`;
  const result = await client.query(sql, Object.values(row));
  bump(table, result.rowCount ? 'copied' : 'skipped');
}

try {
  await client.query('begin');

  // Users: keep the Supabase id. If someone already signed in on the new app
  // with the same email, their data goes to that account instead.
  const userIds = new Map();
  for (const u of data.users) {
    if (!u.email) continue;
    const meta = u.user_metadata || {};
    await insert('"user"', {
      id: u.id,
      name: meta.full_name || meta.name || u.email.split('@')[0],
      email: u.email.toLowerCase(),
      // Google only attaches a sign-in to an existing user whose email is verified.
      emailVerified: Boolean(u.email_confirmed_at || u.confirmed_at || (u.app_metadata?.providers || []).includes('google')),
      image: meta.avatar_url || meta.picture || null,
      createdAt: u.created_at || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const { rows } = await client.query('select id from "user" where email = $1', [u.email.toLowerCase()]);
    userIds.set(u.id, rows[0].id);
  }
  const owner = (row, table) => {
    const id = userIds.get(row.user_id);
    if (!id) bump(table, 'skipped');
    return id;
  };

  const categoryIds = new Set();
  for (const c of data.categories || []) {
    const userId = owner(c, 'categories');
    if (!userId) continue;
    await insert('categories', { id: String(c.id), user_id: userId, name: c.name || 'Untitled', created_at: toTime(c.created_at) || new Date().toISOString() });
    categoryIds.add(String(c.id));
  }

  for (const ch of data.channels || []) {
    const userId = owner(ch, 'channels');
    if (!userId) continue;
    const categoryId = ch.category_id != null && categoryIds.has(String(ch.category_id)) ? String(ch.category_id) : null;
    await insert('channels', {
      id: ch.id,
      user_id: userId,
      name: ch.name ?? null,
      thumbnail: ch.thumbnail ?? null,
      uploads_playlist_id: ch.uploads_playlist_id ?? null,
      category_id: categoryId,
      visible: bool(ch.visible, true),
      cached_videos: JSON.stringify(toJsonArray(ch.cached_videos)),
      last_synced_at: toTime(ch.last_synced_at),
      created_at: toTime(ch.created_at) || new Date().toISOString(),
    });
  }

  for (const v of data.video_metadata || []) {
    const userId = owner(v, 'video_metadata');
    if (!userId || !v.video_id) continue;
    await insert('video_metadata', {
      video_id: v.video_id,
      user_id: userId,
      seen: bool(v.seen),
      saved: bool(v.saved),
      deleted: bool(v.deleted),
      notes: v.notes ?? null,
      custom_title: v.custom_title ?? null,
      last_updated: toTime(v.last_updated) || new Date().toISOString(),
    });
  }

  const SAVED_COLUMNS = [
    'id', 'source_type', 'url', 'normalized_url', 'title', 'description', 'thumbnail_url', 'site_name', 'tags', 'tags_status',
    'note', 'saved_at', 'updated_at', 'video_id', 'channel_id', 'channel_title', 'duration', 'published_at',
  ];
  for (const s of data.saved_items || []) {
    const userId = owner(s, 'saved_items');
    if (!userId) continue;
    const row = { user_id: userId };
    for (const column of SAVED_COLUMNS) if (s[column] !== undefined) row[column] = s[column];
    await insert('saved_items', row);
  }

  for (const t of data.share_tokens || []) {
    const userId = owner(t, 'share_tokens');
    if (!userId) continue;
    await insert('share_tokens', {
      id: t.id,
      user_id: userId,
      token_hash: t.token_hash,
      label: t.label || 'iPhone',
      created_at: t.created_at,
      last_used_at: t.last_used_at ?? null,
      revoked_at: t.revoked_at ?? null,
    });
  }

  await client.query('commit');
} catch (error) {
  await client.query('rollback');
  console.error('Copy failed, nothing was written:', error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}

if (!process.exitCode) {
  console.log('Copied into Neon:');
  for (const [table, c] of Object.entries(counts)) console.log(`  ${table.padEnd(16)} ${c.copied} copied, ${c.skipped} already there or skipped`);
}
