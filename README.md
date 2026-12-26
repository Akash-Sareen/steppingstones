# SteppingStones

A fitness streak app you install from the browser (a PWA). Log walking, push-ups, plank and squats. Every day you log adds a stone to a 3D cairn. Friends get a cairn too, and you compete on a weekly board. Gems pause your streak, and reminders arrive as push notifications.

It runs for free: Supabase (database, sign-in, one Edge Function, scheduled jobs), Cloudflare (hosting), GitHub (builds and backups).

**Documentation:** [akash-sareen.github.io/steppingstones](https://akash-sareen.github.io/steppingstones/) covers the architecture, user flow, API, database, setup and contributing.

## Try it now, with no accounts

```bash
npm install
npm run dev
```

With no `.env.local`, the app starts in **demo mode**: sample history, three sample friends, everything saved on your own device only. In the menu, under Data and account, "Skip to tomorrow" moves the demo clock forward so you can watch streaks, gems and the topple.

## Run it for real

Follow [SETUP.md](SETUP.md). It covers creating the Supabase, Google Cloud, Cloudflare and GitHub accounts and where each key goes.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check, then build into `dist/` |
| `npm test` | 83 tests: the rules in a real Postgres (PGlite), the TypeScript copy of the rules, UI helpers |
| `npm run typecheck` | TypeScript only |
| `npm run gen:vapid` | New VAPID key pair for push |
| `npm run gen:icons` | Redraw the app icons (needs Python and Pillow) |

## How it fits together

- **All rules live in Postgres.** Streaks, gems, points, friends and notification choices are SQL functions in `supabase/migrations/`. The browser can read only its own rows and can write only through those functions. There are no direct write permissions on any table.
- **One clock.** `internal.clock()` is the only place the database asks for the time. Tests swap it for a fake clock, which is how the suite covers midnight, the noon cut-off, the UK clock change and New Year.
- **Offline.** Sets are saved on the phone first (IndexedDB), shown at once, and sent when there is a signal. Each set has an id, so a retry can never count twice.
- **Time zones.** A day is midnight to midnight in the user's own zone. A zone change starts the next local day.
- **Push.** pg_cron calls the `send-push` Edge Function every 5 minutes. The function asks the database which messages are due, sends them with Web Push and records them so none go out twice.
- **3D.** Three.js loads after the first screen, so logging never waits for it. If WebGL is missing or lost, a flat version of the same pile is shown.

## Folders

```
src/                app code (React, TypeScript)
  lib/              rules copy for demo, API wrappers, offline queue, push helpers
  components/       cairn3d.ts (the 3D engine), scene host, small pieces
  screens/          Onboarding, Today, Friends, Progress, Menu
public/             service worker, manifest, icons, security headers
supabase/
  migrations/       schema, rules, social, notifications, account, content, body
  functions/        send-push (Deno)
  schedule.sql      one-time script for the cron jobs
docs/               the documentation site (GitHub Pages)
tests/              db tests (PGlite), engine and UI helper tests
.github/workflows/  deploy, daily keep-alive, weekly encrypted backup
```

## Known limits

- On iPhone, reminders need iOS 16.4 or later and the app added to the Home Screen.
- Google sign-in from an installed iPhone app is the least tested part. SETUP.md has a short "trial" step to check it before you invite friends.
- The free Supabase plan pauses a project after a week with no activity. The daily keep-alive workflow prevents that. It also has no automatic backups, so the weekly encrypted backup workflow covers it.
- The `send-push` function and real push delivery could not be run in the build environment. They are the first thing to test on real phones.
