// The Postgres connection (Neon, created through Vercel → Storage).
//
// One pool per function instance: Vercel's Fluid compute runs many requests on
// the same instance, so they share it. attachDatabasePool closes idle
// connections before the instance is suspended.

import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

/**
 * Neon's URLs say sslmode=require, which pg 8 already treats as verify-full
 * (and warns about on every start). Ask for verify-full outright: same
 * behaviour, no warning, and it stays that way in pg 9.
 */
export const withStrictSsl = (url) => String(url).replace(/([?&])sslmode=(require|prefer|verify-ca)\b/, '$1sslmode=verify-full');

let pool;

export function getPool(env = process.env) {
  if (pool) return pool;
  const url = env.DATABASE_URL || env.POSTGRES_URL;
  if (!url) throw new ConfigError('DATABASE_URL must be set (Vercel → Storage → the Neon database)');
  pool = new pg.Pool({ connectionString: withStrictSsl(url), max: 5, idleTimeoutMillis: 10_000 });
  pool.on('error', (error) => console.error('[pg] idle connection error:', error.message));
  attachDatabasePool(pool);
  return pool;
}

/**
 * query(sql, params) -> rows, for anything with a pg-style `query()` method:
 * the pg Pool here, or PGlite in the tests.
 */
export const makeQuery = (client) => async (text, params = []) => (await client.query(text, params)).rows;
