# BrainTube

A calm, curated YouTube feed, plus everything you save from your phone.

You follow only the channels you choose. New uploads land in **Today** and **Past 7 days**. Anything you want to keep goes to **Saved**: YouTube videos, web pages and Instagram posts, including the ones you send from any app on your iPhone with the **Send to BrainTube** Shortcut.

Live (v1, Netlify): https://braintube808.netlify.app. v2 moves to Vercel; see [TODO.md](TODO.md) for the switch-on steps.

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
| Data | Supabase (Postgres + Auth with Google or email link). Row Level Security on every table. |
| Feed | YouTube Data API v3 from the browser. Each channel is refreshed at most once per hour (about 2 units per channel). |
| Hosting + server | Vercel. Functions in `api/` (thin entries) with the logic in `server/`: `share` (Shortcut + Add dialog), `retag` (AI tags) and `keep-alive` (private, run daily by the `supabase-keep-alive` schedule in `vercel.json` so the free Supabase project never pauses). |
| AI tags | Groq `llama-3.1-8b-instant`, 1–3 tags chosen only from `src/config/tags.json` (edit that list freely). |

Tables: `categories`, `channels` (each row caches its latest videos in `cached_videos`), `video_metadata` (your per-video state: watched, saved, bin, notes, custom title), `saved_items` (everything in Saved, any source) and `share_tokens` (hashes of your Shortcut tokens). The migration for the last two is in [`supabase/migrations/`](supabase/migrations/).

## Setup

### 1. Database (once)

Open the Supabase SQL editor, paste the whole file `supabase/migrations/20261130000000_send_to_braintube.sql` and run it. It only adds new tables and a function; it does not change existing data. It is safe to run twice.

### 2. Environment variables

| Variable | Where | What for |
|---|---|---|
| `VITE_SUPABASE_URL` | browser + server | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | browser | Supabase public (anon) key |
| `VITE_YOUTUBE_API_KEY` | browser | YouTube Data API key for the feed (can be overridden per device in Settings) |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | Lets the functions write for the user identified by the token. Never expose it to the browser. |
| `YOUTUBE_API_KEY` | server only (optional) | Defaults to `VITE_YOUTUBE_API_KEY` |
| `GROQ_API_KEY` | server only | AI tags. Without it, items are saved untagged and can be tagged later. |
| `SUPABASE_URL` | server only (optional) | Defaults to `VITE_SUPABASE_URL` |

Locally they go in `.env` (git-ignored). On Vercel: Project → Settings → Environment Variables. Server-only variables must **not** start with `VITE_`, or Vite would put them in the browser bundle.

### 3. Run locally

```bash
npm install
vercel link          # once: connects this folder to the Vercel project
vercel dev           # app + functions on http://localhost:3000
```

`npm run dev` alone runs only the app (the Add dialog and the Shortcut endpoint need the functions). Open `http://localhost:5173/?demo` to see the UI with sample data, without signing in and without touching Supabase (dev only).

### 4. iPhone Shortcut

In BrainTube: **Settings → Share from iPhone → Create token**. Then build the Shortcut following [docs/IOS_SHORTCUT.md](docs/IOS_SHORTCUT.md).

## Scripts

```bash
npm test                          # Vitest: link parsing, SSRF guard, tagging, share + retag handlers
npm run lint
npm run build
node scripts/backup-supabase.mjs  # read-only JSON export of your tables to backups/ (needs the service role key)
BT_TOKEN=bt_... scripts/smoke-share.sh   # curl tour of the share endpoint (BASE defaults to http://localhost:3000)
```

## Keyboard

`/` search · `N` add · `Shift+S` show or hide Saved · `[` collapse sidebar · in the viewer: `←` `→` browse, `W` watched, `S` save, `Esc` close.
