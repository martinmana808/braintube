#!/usr/bin/env node
// Applies db/migrations/*.sql, in name order, to the database in DATABASE_URL.
//
//   npm run db:migrate
//
// Reads .env.local (written by `vercel env pull`) and .env. Each file runs once,
// inside a transaction; applied files are recorded in the _migrations table.

import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import pg from 'pg';
import { withStrictSsl } from '../server/lib/pg.js';

dotenv.config({ path: ['.env.local', '.env'], quiet: true });

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Run `vercel env pull .env.local` first.');
  process.exit(1);
}

const dir = path.resolve('db/migrations');
const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.sql')).sort();

const client = new pg.Client({ connectionString: withStrictSsl(url) });
await client.connect();
try {
  await client.query('create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())');
  const applied = new Set((await client.query('select name from _migrations')).rows.map((r) => r.name));
  let count = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await fs.readFile(path.join(dir, file), 'utf8');
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query('insert into _migrations (name) values ($1)', [file]);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw new Error(`${file}: ${error.message}`);
    }
    console.log(`applied ${file}`);
    count += 1;
  }
  console.log(count ? `Done: ${count} migration(s) applied.` : 'Database is up to date.');
} finally {
  await client.end();
}
