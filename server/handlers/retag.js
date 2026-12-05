// POST /api/retag (Vercel entry: api/retag.js)
//
// Tags saved items that were saved without tags (Groq was slow, rate limited
// or down). Called by the signed-in web app ("Retag untagged" in Settings,
// and quietly when the app opens). Supabase user JWT only, no share tokens.
//
// Body:  { "limit": 10, "includeFailed": false }   (both optional; limit 1-25)
//        includeFailed:true also retries items whose tagging failed permanently
//        (use it for the "Retag untagged" button, not for the automatic retry).
// Reply: { ok, processed, remaining, items: [{ id, tags, tags_status }] }

import { buildDeps } from '../lib/deps.js';
import { NotFoundError } from '../lib/db.js';
import { json, normalizeHeaders, parseJsonBody, preflight } from '../lib/http.js';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 25;

export function createRetagHandler(depsOrFactory) {
  const getDeps = typeof depsOrFactory === 'function' ? depsOrFactory : () => depsOrFactory;

  return async function retagHandler(event) {
    const method = String(event?.httpMethod || 'GET').toUpperCase();
    if (method === 'OPTIONS') return preflight();
    if (method !== 'POST') return json(405, { ok: false, message: 'Use POST' });

    let deps;
    try {
      deps = getDeps();
    } catch (error) {
      console.error('[retag] configuration error:', error?.message);
      return json(500, { ok: false, message: 'BrainTube server is not configured' });
    }
    const log = deps.log || console;
    const startedAt = deps.now();
    const remaining = () => (deps.deadlineMs ?? 9000) - (deps.now() - startedAt);

    try {
      const auth = await deps.auth(normalizeHeaders(event.headers), { allowShareTokens: false });
      if (!auth.ok) return json(auth.status, { ok: false, message: auth.message });

      const body = parseJsonBody(event);
      if (!body.ok) return json(400, { ok: false, message: 'The request body must be JSON' });
      const requested = Number(body.value.limit);
      const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, MAX_LIMIT) : DEFAULT_LIMIT;
      const statuses = body.value.includeFailed === true ? ['pending', 'failed'] : ['pending'];

      const candidates = await deps.db.listTagCandidates(auth.userId, limit, statuses);
      const items = [];
      let stopReason = null;

      for (const item of candidates) {
        const budget = Math.min(2000, remaining() - 1200);
        if (budget < 300) break;
        const result = await deps.tagger(
          {
            source: item.source_type,
            title: item.title,
            description: item.description,
            channel: item.channel_title,
            site: item.site_name,
          },
          { timeoutMs: budget },
        );
        if (result.code === 'NO_KEY') {
          stopReason = 'AI tagging is not configured on the server';
          break;
        }
        if (result.status === 'pending') {
          items.push({ id: item.id, tags: item.tags || [], tags_status: item.tags_status });
          if (result.code === 'RATE_LIMIT') {
            stopReason = 'AI tagging is rate limited. Try again in a minute';
            break;
          }
          continue;
        }
        let updated;
        try {
          updated = await deps.db.updateSavedItem(auth.userId, item.id, { tags: result.tags, tags_status: result.status });
        } catch (error) {
          if (error instanceof NotFoundError) continue; // removed by the user while this ran
          throw error;
        }
        items.push({ id: updated.id, tags: updated.tags, tags_status: updated.tags_status });
      }

      if (stopReason && items.length === 0) return json(503, { ok: false, message: stopReason });

      const left = await deps.db.countTagCandidates(auth.userId, statuses);
      const processed = items.filter((entry) => entry.tags_status !== 'pending' && entry.tags_status !== 'failed').length;
      return json(200, {
        ok: true,
        processed,
        remaining: left,
        items,
        message: stopReason || (processed ? `Tagged ${processed} item${processed === 1 ? '' : 's'}` : 'Nothing to tag'),
      });
    } catch (error) {
      log.error?.('[retag] failed:', error?.message);
      return json(500, { ok: false, message: 'Something went wrong. Try again' });
    }
  };
}

export const handler = createRetagHandler(() => buildDeps());
