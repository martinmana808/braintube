# TODO

## Live on Vercel + Neon: what's left (only Martín can do these)
- [x] Vercel project `braintube` with a Neon database (São Paulo), tables created, production at https://braintube-pi.vercel.app
- [ ] Google sign-in: Google Cloud → APIs & Services → Credentials → Create OAuth client ID (Web application).
      Authorized JavaScript origin `https://braintube-pi.vercel.app`; redirect URI `https://braintube-pi.vercel.app/api/auth/callback/google`
      (for local `vercel dev` also add `http://localhost:3000` and `http://localhost:3000/api/auth/callback/google`).
      Put `GOOGLE_CLIENT_ID=…` and `GOOGLE_CLIENT_SECRET=…` in `.env`; then they go to Vercel and the app is redeployed.
- [ ] Copy the old data: put `SUPABASE_SERVICE_ROLE_KEY=…` in `.env` (Supabase → Project Settings → API keys), then
      `npm run copy-from-supabase -- --dry-run` (backup only) and `npm run copy-from-supabase`. It only reads Supabase.
- [ ] Sign in on https://braintube-pi.vercel.app with the same Google account and check your channels and saved videos are there.
- [ ] Settings → Share from iPhone → create a token, then build the Shortcut (docs/IOS_SHORTCUT.md).
- [ ] Netlify: stop auto-deploys or delete the site. Then merge `feature/v2-send-to-braintube` into `main` and run `vercel git connect`, so pushes deploy.
- [ ] Supabase: once the copy is checked, pause or delete the project.
- [ ] GOAL.md: update the "Live" line (only Martín changes the goal).

## Fix
- [x] Supabase kept pausing (free tier, 7 days without activity). Gone for good: the data moved to Neon, which sleeps when idle and wakes on the next request. No keep-alive needed.

## Later (out of scope for v2)
- [ ] Follow websites by RSS as sources (a `sources` table next to `channels`; `saved_items` already fits).
- [ ] Detect new YouTube uploads through the channel RSS feed (`youtube.com/feeds/videos.xml?channel_id=…`) to save API quota.
- [ ] Restrict the YouTube API key by HTTP referrer (it ships in the browser bundle).
- [ ] Package with Capacitor and add a native share extension (no Shortcut needed).
- [x] App opens with no connection at all (service worker / PWA). Built on `sprint-20261202`: production builds register `/sw.js`, which caches the app; check on the phone once it's deployed.
- [x] Code-split the bundle: viewer, dialogs and login load on first use; React, the sign-in library and motion are separate cached chunks (app chunk ~84 KB gzip). Next step would be dropping motion (~50 KB gzip).
- [ ] A nicer address than braintube-pi.vercel.app (a custom domain), then update BETTER_AUTH_URL and the Google redirect URI.
