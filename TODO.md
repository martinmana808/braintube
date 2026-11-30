# TODO

## To switch on "Send to BrainTube" (v2)
- [ ] Run `supabase/migrations/20261130000000_send_to_braintube.sql` in the Supabase SQL editor.
- [ ] Add `SUPABASE_SERVICE_ROLE_KEY` and `GROQ_API_KEY` to Netlify (and to the local `.env` for `netlify dev`).
- [ ] Merge `feature/v2-send-to-braintube` and deploy.
- [ ] Settings → Share from iPhone → create a token, then build the Shortcut (docs/IOS_SHORTCUT.md).

## Fix
- [ ] The GitHub action that keeps Supabase alive (`.github/workflows/keep-alive.yml`) needs checking: it pings `channels` with the anon key and relies on any HTTP answer counting as activity.

## Later (out of scope for v2)
- [ ] Follow websites by RSS as sources (a `sources` table next to `channels`; `saved_items` already fits).
- [ ] Detect new YouTube uploads through the channel RSS feed (`youtube.com/feeds/videos.xml?channel_id=…`) to save API quota.
- [ ] Restrict the YouTube API key by HTTP referrer (it ships in the browser bundle).
- [ ] Package with Capacitor and add a native share extension (no Shortcut needed).
- [ ] App opens with no connection at all (service worker / PWA). Today the data is offline-first, but the page itself needs a connection to load.
- [ ] Code-split the bundle (Supabase, motion and Radix make the main chunk ~260 KB gzipped).
- [ ] Consider moving off Supabase's free tier pausing (the keep-alive action), as its own project.
