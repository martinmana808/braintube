#!/usr/bin/env node
// Read-only backup of BrainTube's Supabase tables to local JSON files.
//
//   node scripts/backup-supabase.mjs
//
// Needs in .env: VITE_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.
// Writes backups/<YYYY-MM-DD_HHmm>/<table>.json (backups/ is git-ignored: it
// contains personal data). Tables that don't exist yet are skipped.

import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ quiet: true });

const TABLES = ['categories', 'channels', 'video_metadata', 'saved_items', 'share_tokens'];
const PAGE_SIZE = 1000;

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error('Missing VITE_SUPABASE_URL (or SUPABASE_URL) and/or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const pad = (n) => String(n).padStart(2, '0');
const now = new Date(); // local time of this machine
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
const outDir = path.resolve('backups', stamp);

const isMissingTable = (error) =>
  error?.code === '42P01' || error?.code === 'PGRST205' || /does not exist|could not find the table/i.test(error?.message || '');

async function dumpTable(table) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase.from(table).select('*').range(from, from + PAGE_SIZE - 1);
    if (error) {
      if (isMissingTable(error)) return null;
      throw new Error(`${table}: ${error.message}`);
    }
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

await fs.mkdir(outDir, { recursive: true });
const summary = [];
for (const table of TABLES) {
  const rows = await dumpTable(table);
  if (rows === null) {
    summary.push([table, 'skipped (table does not exist)']);
    continue;
  }
  await fs.writeFile(path.join(outDir, `${table}.json`), `${JSON.stringify(rows, null, 2)}\n`);
  summary.push([table, `${rows.length} rows`]);
}

console.log(`Backup written to ${outDir}`);
for (const [table, result] of summary) console.log(`  ${table.padEnd(16)} ${result}`);
