// AI tagging with Groq, restricted to a CLOSED list of tags
// (src/config/tags.json). Anything the model returns that is not on the list
// is dropped.
//
// tag(item, { timeoutMs }) -> { tags: string[], status: 'done' | 'pending' | 'failed' }
//   done     the model answered (tags may be empty when nothing fits)
//   pending  temporary problem (timeout, rate limit, 5xx, network, missing key): retry later
//   failed   permanent problem (bad request): retry only on demand

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const TAG_MODEL = 'llama-3.1-8b-instant';
export const MAX_TAGS = 3;

/** Keeps only tags from the allowed list (case-insensitive), canonical spelling, max 3, no duplicates. */
export function filterTags(candidates, allowedTags) {
  const canonical = new Map(allowedTags.map((tag) => [tag.trim().toLowerCase(), tag]));
  const picked = [];
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    if (typeof candidate !== 'string') continue;
    const tag = canonical.get(candidate.replace(/^#/, '').trim().toLowerCase());
    if (tag && !picked.includes(tag)) picked.push(tag);
    if (picked.length === MAX_TAGS) break;
  }
  return picked;
}

const describe = (item) => {
  const lines = [];
  if (item.source) lines.push(`Source: ${item.source}`);
  if (item.title) lines.push(`Title: ${item.title}`);
  if (item.channel) lines.push(`Channel: ${item.channel}`);
  if (item.site) lines.push(`Site: ${item.site}`);
  if (item.description) lines.push(`Description: ${String(item.description).slice(0, 600)}`);
  return lines.join('\n');
};

export function createTagger({ apiKey, allowedTags, fetchImpl = fetch, model = TAG_MODEL, log = console.log } = {}) {
  if (!Array.isArray(allowedTags) || allowedTags.length === 0) {
    throw new Error('createTagger needs a non-empty allowedTags list');
  }

  const systemPrompt = [
    'You label items saved to a personal library.',
    `Pick 1 to ${MAX_TAGS} tags that best describe the item, ONLY from this list:`,
    JSON.stringify(allowedTags),
    'Use the exact spelling from the list. If nothing fits, return an empty list.',
    'Reply with JSON only, in this shape: {"tags": ["..."]}',
  ].join('\n');

  return async function tag(item, { timeoutMs = 2000 } = {}) {
    if (!apiKey) return { tags: [], status: 'pending', code: 'NO_KEY', error: 'GROQ_API_KEY missing' };
    if (timeoutMs < 200) return { tags: [], status: 'pending', error: 'No time left' };

    try {
      const response = await fetchImpl(GROQ_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 60,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: describe(item) },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        const temporary = response.status === 429 || response.status >= 500 || response.status === 408;
        return {
          tags: [],
          status: temporary ? 'pending' : 'failed',
          code: response.status === 429 ? 'RATE_LIMIT' : undefined,
          error: `Groq HTTP ${response.status}`,
        };
      }

      const data = await response.json();
      if (data?.usage?.total_tokens) log(`[quota] groq +${data.usage.total_tokens} tokens`);
      const content = data?.choices?.[0]?.message?.content || '{}';
      let parsed;
      try {
        parsed = JSON.parse(content);
      } catch {
        return { tags: [], status: 'failed', error: 'Groq returned invalid JSON' };
      }
      return { tags: filterTags(parsed?.tags, allowedTags), status: 'done' };
    } catch (error) {
      return { tags: [], status: 'pending', error: error?.name === 'TimeoutError' ? 'Timed out' : error?.message };
    }
  };
}
