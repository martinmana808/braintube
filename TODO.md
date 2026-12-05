# TODO

## To switch on v2 (on Vercel)
- [ ] Run `supabase/migrations/20261130000000_send_to_braintube.sql` in the Supabase SQL editor.
- [ ] Vercel → Add New → Project → import the `BrainTube` GitHub repo (`vercel.json` sets Vite, the build and the functions).
- [ ] Vercel → Settings → Environment Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_YOUTUBE_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY` (same values as Netlify / `.env`).
- [ ] Supabase → Authentication → URL Configuration: set the Site URL to the new Vercel address and add it to Redirect URLs, or Google and email sign-in send you back to Netlify.
- [ ] Merge `feature/v2-send-to-braintube` into `main`; Vercel deploys it.
- [ ] Vercel → Schedules: `supabase-keep-alive` is listed; press Run once and check it succeeds.
- [ ] Netlify: stop auto-deploys or delete the site (it would keep building `main`, now without its functions).
- [ ] Settings → Share from iPhone → create a token, then build the Shortcut (docs/IOS_SHORTCUT.md).

## Fix
- [x] Supabase kept pausing: the GitHub keep-alive action had been failing since March and GitHub switched it off in May. Replaced by a daily Vercel schedule (`supabase-keep-alive` → `api/keep-alive.js`). It starts running once v2 is deployed on Vercel; until then, opening the app at least once a week keeps the project awake.

## Later (out of scope for v2)
- [ ] Follow websites by RSS as sources (a `sources` table next to `channels`; `saved_items` already fits).
- [ ] Detect new YouTube uploads through the channel RSS feed (`youtube.com/feeds/videos.xml?channel_id=…`) to save API quota.
- [ ] Restrict the YouTube API key by HTTP referrer (it ships in the browser bundle).
- [ ] Package with Capacitor and add a native share extension (no Shortcut needed).
- [x] App opens with no connection at all (service worker / PWA). Built on `sprint-20261202`: production builds register `/sw.js`, which caches the app; check on the phone once it's deployed.
- [x] Code-split the bundle: viewer, dialogs and login load on first use; React, Supabase and motion are separate cached chunks (app chunk ~84 KB gzip). Next step would be dropping motion (~50 KB gzip).
- [ ] Consider moving off Supabase's free tier pausing (the keep-alive action), as its own project.
