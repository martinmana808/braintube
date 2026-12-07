// A real Postgres in memory (PGlite) with BrainTube's schema, for tests that
// run actual SQL. Nothing here talks to Neon or any other cloud database.
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { makeQuery } from '../server/lib/pg.js';

const MIGRATIONS = path.resolve(import.meta.dirname, '../db/migrations');

export const USERS = {
  a: { id: '11111111-1111-1111-1111-111111111111', email: 'a@example.com' },
  b: { id: 'better-auth-style-id-for-user-b00', email: 'b@example.com' },
};

export async function createTestDatabase() {
  const db = new PGlite();
  for (const file of fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(fs.readFileSync(path.join(MIGRATIONS, file), 'utf8'));
  }
  for (const user of Object.values(USERS)) {
    await db.query('insert into "user" (id, name, email, "emailVerified") values ($1, $2, $3, true)', [user.id, user.email, user.email]);
  }
  return { db, query: makeQuery(db) };
}
