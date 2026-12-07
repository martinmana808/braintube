# BrainTube

A calm, curated YouTube feed, plus everything you save from your phone.

You follow only the channels you choose. New uploads land in **Today** and **Past 7 days**. Anything you want to keep goes to **Saved**: YouTube videos, web pages and Instagram posts, including the ones you send from any app on your iPhone with the **Send to BrainTube** Shortcut.

Live (v2, Vercel + Neon): https://braintube-pi.vercel.app. The old v1 (Netlify + Supabase) still runs at https://braintube808.netlify.app until it is switched off; see [TODO.md](TODO.md).

## What it does

- **Three columns.** Today, Past 7 days and Saved (show or hide Saved with the sidebar or `Shift+S`). Each feed column has an All / Unwatched switch. Videos you move to the bin stay in a collapsible Bin at the bottom of Today.
- **Viewer.** Click any card to open it full screen. Next and previous (`←` `→`) move through the column you opened it from, frozen as it was when you opened it, so saving or binning never reshuffles what you are paging through. An *Up next* rail shows the rest of that column. Videos resume where you left off and are marked as watched when they end.
- **Sidebar.** Search (`/`), filters for length (Short ≤ 3 min / Long) and source (YouTube / Web / Instagram), your channels with today's and this week's unwatched counts, and categories. Click a channel or a category's target icon to focus on it.
- **Saved.** YouTube videos, web pages (title, description, image from the page) and Instagram posts (official embed). Notes, rename, AI tags from your own list, a tag filter, and Undo when you remove something.
- **Add to BrainTube** (`N`). Paste any link or `@handle`. For a YouTube video you choose *Save video*, *Follow channel* or *Both*. Saving a video does not follow its channel.
- **Send to BrainTube from iPhone.** An iOS Shortcut in the Share menu of every app. See [docs/IOS_SHORTCUT.md](docs/IOS_SHORTCUT.md).
- **Offline-first.** Everything is cached on the device and shows instantly. Changes made offline are queued and sent when the connection comes back.
- **Light theme only.**

## How it works

| Part | What |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS 4, Radix UI, motion, Sonner. `src/` |
| Data | Neon Postgres, created through Vercel (Storage). The browser never talks to the database: it goes through `/api/data`, which scopes every read and write to the signed-in user. |
| Sign-in | Better Auth with Google (`/api/auth/*`), session in an httpOnly cookie, users in the same database. The signed-in user is also remembered on the device, so the app opens offline. |
| Feed | YouTube Data API v3 from the browser. Each channel is refreshed at most once per hour (about 2 units per channel). |
| Hosting + server | Vercel, functions in São Paulo (`gru1`, next to the database). Entries in `api/`, logic in `server/`: `data` (the app's reads and writes), `auth` (sign-in), `share` (Shortcut + Add dialog) and `retag` (AI tags). |
| AI tags | Groq `llama-3.1-8b-instant`, 1–3 tags chosen only from `src/config/tags.json` (edit that list freely). |

Tables: `categories`, `channels` (each row caches its latest videos in `cached_videos`), `video_metadata` (your per-video state: watched, saved, bin, notes, custom title), `saved_items` (everything in Saved, any source), `share_tokens` (hashes of your Shortcut tokens), plus Better Auth's `user`, `session`, `account` and `verification`. The schema is in [`db/migrations/`](db/migrations/).

## Setup

### 1. Database

The Neon database is created from Vercel (Storage → Neon, or `vercel install neon`), which also adds `DATABASE_URL` to the project. Then:

```bash
vercel env pull .env.local   # DATABASE_URL and the other project variables
npm run db:migrate           # creates the tables (safe to run again; only new files run)
```

### 2. Environment variables

| Variable | Where | What for |
|---|---|---|
| `DATABASE_URL` | server only | Neon connection string (added by Vercel when the database is connected) |
| `BETTER_AUTH_SECRET` | server only | Random string, 32+ characters, signs the session cookie |
| `BETTER_AUTH_URL` | server only | The app's address: `https://braintube-pi.vercel.app` in production, `http://localhost:3000` locally |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | server only | Google Cloud → APIs & Services → Credentials → OAuth client (Web). Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google` |
| `VITE_YOUTUBE_API_KEY` | browser | YouTube Data API key for the feed (can be overridden per device in Settings) |
| `YOUTUBE_API_KEY` | server only (optional) | Defaults to `VITE_YOUTUBE_API_KEY` |
| `GROQ_API_KEY` | server only | AI tags. Without it, items are saved untagged and can be tagged later. |

On Vercel: Project → Settings → Environment Variables (`vercel env pull .env.local` copies them for local use). Server-only variables must **not** start with `VITE_`, or Vite would put them in the browser bundle.

### 3. Run locally

```bash
npm install
vercel link          # once: connects this folder to the Vercel project
vercel dev           # app + functions on http://localhost:3000
```

`npm run dev` alone runs only the app (sign-in, data, the Add dialog and the Shortcut endpoint need the functions). Open `http://localhost:5173/?demo` to see the UI with sample data, without signing in and without touching the server (dev only).

### 4. iPhone Shortcut

In BrainTube: **Settings → Share from iPhone → Create token**. Then build the Shortcut following [docs/IOS_SHORTCUT.md](docs/IOS_SHORTCUT.md).

## Scripts

```bash
npm test                          # Vitest: link parsing, SSRF guard, tagging, handlers; SQL runs on PGlite (in-memory Postgres)
npm run lint
npm run build
npm run db:migrate                # apply db/migrations/*.sql to DATABASE_URL
npm run copy-from-supabase        # one-time copy of the old Supabase data (reads Supabase only; --dry-run to just back up)
BT_TOKEN=bt_... scripts/smoke-share.sh   # curl tour of the share endpoint (BASE defaults to http://localhost:3000)
```

## Keyboard

`/` search · `N` add · `Shift+S` show or hide Saved · `[` collapse sidebar · in the viewer: `←` `→` browse, `W` watched, `S` save, `Esc` close.
