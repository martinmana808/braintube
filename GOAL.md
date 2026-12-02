# Goal: braintube

**What it is:** A calm, curated YouTube feed of only the channels I choose, plus everything I save from my phone.
**For:** Me, on the Mac in the browser, and on my iPhone through the Share menu.
**Live:** yes: https://braintube808.netlify.app (Netlify, from `main`, Supabase database). The v2 branch isn't live yet. Agents never touch Supabase or Netlify and never run the migration.

## MVP: done when
- [x] Today, Past 7 days and Saved columns, from only the channels I follow
- [x] A viewer that resumes where I left off and marks videos watched
- [ ] "Send to BrainTube" from any iPhone app lands in Saved (built on the v2 branch, not switched on)
- [ ] Saved holds YouTube videos, web pages and Instagram posts, with notes and AI tags (built on v2, not live)
- [ ] The app opens with no connection at all

## After the MVP
- Follow websites by RSS
- Detect new uploads through RSS to save YouTube API quota
- Restrict the YouTube API key to the site
- A smaller bundle (code-split)

## Not now
- A native share extension (Capacitor)

<!-- Only Martín changes the goal. Agents tick a box only once it's built and checked, and never reword it. -->
