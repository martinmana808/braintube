# BrainTube Project Index

## Project Summary
BrainTube is a calm, curated YouTube feed (Today / Past 7 days) plus a Saved column for YouTube videos, web pages and Instagram posts, including links sent from any iPhone app with the "Send to BrainTube" Shortcut.
**Tech Stack**: React 19, Vite, Tailwind CSS 4, Radix UI, motion, Neon Postgres (through Vercel), Better Auth (Google), Vercel Functions, YouTube Data API v3, Groq (llama-3.1-8b-instant, tags only).

### [2026-12-07] Supabase replaced by Neon + Better Auth, live on Vercel | [Technical Details](./PROJECT_log-detail.md#log-20261207-neon)
- Data in a Neon database created through Vercel (São Paulo); sign-in with Google through Better Auth; the browser goes through `/api/data`.
- Live at https://braintube-pi.vercel.app. Google OAuth keys and the one-time data copy from Supabase are Martín's steps (TODO.md).

### [2026-12-04] Hosting moves from Netlify to Vercel | [Technical Details](./PROJECT_log-detail.md#log-20261204-vercel)
- Merged the overnight sprint (`sprint-20261202`: offline open, outbox fixes, server hardening, code-split) into v2.
- Server functions now run on Vercel (`/api/share`, `/api/retag`); the Supabase keep-alive is a private daily Vercel schedule.
- Not deployed: the Vercel project, env vars and Supabase redirect URLs are Martín's steps (TODO.md).

### [2026-12-04] Supabase keep-alive moved to Netlify | [Technical Details](./PROJECT_log-detail.md#log-20261204-keep-alive)
- The free Supabase project had paused (unreachable from about March 2026); it is active again.
- Replaced the GitHub keep-alive action (failing, then disabled by GitHub for inactivity) with a daily Netlify scheduled function.

### [2026-11-30] v2 Rebuild + Send to BrainTube (iOS Shortcut) | [Technical Details](./PROJECT_log-detail.md#log-20261130-v2-send-to-braintube)
- Rebuilt the frontend from scratch: light-only design system, same sidebar + three-column layout, full-screen viewer that pages through the column it was opened from.
- New `saved_items` and `share_tokens` tables (migration in `supabase/migrations/`, not applied automatically); Saved now holds YouTube, web and Instagram items with notes and AI tags from a closed list.
- New `share` and `retag` Netlify Functions (token or session auth, SSRF-safe page fetch, rate limit) and `docs/IOS_SHORTCUT.md`; 172 Vitest tests.
- Removed AI summaries, the transcript function and the summary share page; "Add video" now saves without following the channel.

### [2026-03-12] Restore Manual Add Video & Dev Force Fetch | [Technical Details](./PROJECT_log-detail.md#log-20260312-add-video-and-force-fetch)
- Safely relocated Add Video to existing Sidebar Add dropdown to improve accessibility across columns
- Created conditional UI elements relying on import.meta.env.DEV targeting power users in localhost debugging contexts
- Resolved related missing UI dependencies & warnings that interfered with code cleanliness


### [2026-03-13] AI Video Summaries with Timestamps | [Technical Details](./PROJECT_log-detail.md#log-20260313-ai-video-summaries)
- Improved transcript reliability by switching to `youtube-transcript` library
- Enhanced AI summaries to include structured Key Moments with timestamps
- Implemented clickable UI timestamps in the video modal to seek the player

## History
### [2026-02-27] Fix: Remove Videos When Deleting Channel | [Technical Details](./PROJECT_log-detail.md#log-20260227-remove-channel-videos)
- Cleaned up React State and LocalStorage cache on `removeChannel` call so deleted channel's videos disappear instantly from view without refreshing or waiting for cache eviction.


### [2026-02-27] Fix: Duplicate Key Multi-Tenancy Error | [Technical Details](./PROJECT_log-detail.md#log-20260227-multi-tenancy-fix)
- Created SQL migration script to change `channels` and `video_metadata` primary keys to composite keys (`id`, `user_id`).
- Resolved issue preventing multiple users from adding the same YouTube channel.

### [2026-02-27] Video Card Layout & Saved Videos Count Fixes | [Technical Details](./PROJECT_log-detail.md#log-20260227-videocard-styling-fixes)
- Right-aligned and styled flex column for .video-card__actions action buttons.
- Hid delete icon button for videos properly in saved category.
- Fixed 0-count errors in Saved Videos column and added total pill count in Sidebar.
- Cleanups in component hierarchy and unused variables.
### [2026-02-25] Feature: Settings Modal & UI Refactor | [Technical Details](./PROJECT_log-detail.md#log-20260225-ui-refactor-settings)
- Implemented user-managed API keys via a new Settings Modal.
- Refactored layout: removed feed header, moved "Refresh Feed" and "Sign Out" to sidebar/settings.
- Optimized React performance and resolved lingering lint issues (including `ReferenceError` fix).
- Added quota-limit tooltip to "Refresh Feed" button.
- Fixed zero-counts displayed for the "Saved" video metrics. 
### [2026-02-25] Fix: "Add Channel" Button Disabled | [Technical Details](./PROJECT_log-detail.md#log-20260225-channel-fix)
- Resolved issue where `YOUTUBE_API_KEY` was not passed to `SettingsPanel`.
- Fixed permanently disabled state of the "Add Channel" submission button.
### [2026-02-25] Documentation Sync & Manifesto Initialization | [Technical Details](./PROJECT_log-detail.md#log-20260225-docs-manifesto)
- Updated `README.md` to remove deprecated features (AI Chat).
- Initialized `GEMINI--manifesto.md` with project vision and goals.
- Synchronized documentation with the Antigravity Master Logging Protocol.
### [2026-02-09] New Features: Shorts, Notes, Saved Flow, & Filters | [Technical Details](./PROJECT_log-detail.md#log-20260209-new-features)
- **Shorts**: Updated definition to **3 minutes** (180s) and added filter toggle.
- **Notes**: Restricted to **saved videos**, with **unsave protection**.
- **Saved Logic**: Videos now **move** to the Saved column and are hidden from Recents.
- **Counters**: Added visual indicators for **Today** and **Past 7 Days** video counts per channel.
### [2026-02-02] YOLO Dashboard & Video Modal Enhancements | [Technical Details](./PROJECT_log-detail.md#log-20260202-yolo-dashboard)
- Implemented **Carousel**, **Notes**, **Saved Column**, **Shorts Tag**, and **Hover Actions**.
- Fixed **Auth Display**, **Category Bug**, and **AI Summary** error handling.
- Removed **AI Chat** feature.
### [2026-02-02] Documentation & Roadmap Update | [Technical Details](./PROJECT_log-detail.md#log-20260202-docs-and-todo)
- Created `QUOTA-ECONOMY.md` strategy document.
- Updated `README.md` and `TODO.md` with new priorities and system details.
- Injected debug logging for sync logic analysis.

### [2026-02-02] Implement API Quota Tracking | [Technical Details](./PROJECT_log-detail.md#log-20260202-quota-tracking)
- Implemented `quota.js` service to track daily YouTube (10k limit) and Groq usage.
- Added real-time usage stats ("YT: 154/10k", "AI: 2048 toks") to Dashboard header.

### [2026-02-02] Fix SettingsPanel Crash | [Technical Details](./PROJECT_log-detail.md#log-20260202-settings-panel-crash)
- Resolved `TypeError` in `SettingsPanel` by initializing missing `collapsedCategories` state in `Dashboard.jsx`.

### [2026-02-02] Fix Infinite Sync Loop | [Technical Details](./PROJECT_log-detail.md#log-20260202-sync-loop-fix)
- Identified and fixed an infinite synchronization loop in `Dashboard.jsx`.
- Implemented `useRef` based locking to prevent recursive effect triggers.


### [2026-01-07] AI Implementation Documentation | [Technical Details](./PROJECT_log-detail.md#log-20260107-ai-documentation)
- Created `ai_explanation_260107.md` detailing Groq and Custom Scraper implementation.
- Analyzed and documented the "Deep Scraping" strategy used in Netlify functions.

### [2026-01-07] Application Launch Verification | [Technical Details](./PROJECT_log-detail.md#log-20260107-app-launch)
- Successfully started development server at `http://localhost:5175`.
- Verified environment variable requirements for Supabase, YouTube, and Groq.
- Requested manual browser verification due to tool limitations.

### [2026-01-03] Strict Schedule & Keep Alive | [Technical Details](./PROJECT_log-detail.md#log-20260103-strict-schedule)
- Implemented strict hourly sync (max 24 checks/day) to prevent double-fetching.
- Added GitHub Action (`keep-alive.yml`) to ping Supabase weekly and prevent project pausing.

### [2026-01-03] Optimized Sync & UI Cleanup | [Technical Details](./PROJECT_log-detail.md#log-20260103-optimized-sync)
- Optimized `fetchVideos` to only fetch durations for new videos, saving API quota.
- Implemented smart cache merging in `Dashboard.jsx` to preserve history.
- Removed intrusive "Sync Up to Date" and "Sync Started" alerts.

### [2026-01-02] Hybrid Caching & Quota Protection | [Technical Details](./PROJECT_log-detail.md#log-20260102-hybrid-caching)
- Implemented 3-tier caching (LocalStorage, Supabase, YouTube) to save API quota.
- Added "Once a day" background sync logic for monitoring 18 channels.
- Added "Refresh Feed" button and Quota Error UI banner.
- Verified and preserved Supabase 406 fix and AI Chat fallback improvements.

### [2026-01-02] Debugging AI & Supabase Errors | [Technical Details](./PROJECT_log-detail.md#log-20260102-ai-debug)
- Fixed Auth redirect by instructing on Supabase whitelist.
- Replaced `youtubei.js` with `youtube-transcript` to resolve 400 Precondition errors.
- Added detailed logging to `get-transcript` Netlify function.
- Identified Supabase 406 error as missing RLS policies and provided SQL fix.
