---
title: Configuration
nav_order: 8
---

# Configuration
{: .no_toc }

Every setting, where it lives and what reads it. No real values are listed here.

1. TOC
{:toc}

## Where each value goes

```mermaid
flowchart LR
  subgraph gh["GitHub Actions"]
    vars["Variables<br/>public values"]
    secrets["Secrets"]
  end
  subgraph sb["Supabase"]
    fnsec["Edge Function secrets"]
    vault["Vault"]
  end
  vars -->|"at build time"| app["App bundle<br/>anyone can read it"]
  secrets -->|"at deploy time"| dep["Supabase CLI, Wrangler,<br/>backup"]
  fnsec --> push["send-push"]
  vault --> cron["pg_cron job"]
  cron -->|"x-cron-secret"| push
```

## App build

Read by Vite when the app is built, in `src/config.ts`. They end up in the public JavaScript, so only public values go here.

| Variable | Used for |
| --- | --- |
| `VITE_SUPABASE_URL` | Address of the Supabase project |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Identifies the app to Supabase. Row level security protects the data |
| `VITE_VAPID_PUBLIC_KEY` | Lets the browser subscribe to push |

Locally they come from `.env.local`. If either Supabase value is empty, the app runs in demo mode. If only the VAPID key is empty, reminders are unavailable.

## GitHub

In **Settings, Secrets and variables, Actions**.

| Name | Type | Used by | For |
| --- | --- | --- | --- |
| `SUPABASE_URL` | Variable | Build, keep-alive | Becomes `VITE_SUPABASE_URL` |
| `SUPABASE_PUBLISHABLE_KEY` | Variable | Build, keep-alive | Becomes `VITE_SUPABASE_PUBLISHABLE_KEY` |
| `VAPID_PUBLIC_KEY` | Variable | Build | Becomes `VITE_VAPID_PUBLIC_KEY` |
| `SUPABASE_PROJECT_REF` | Variable | Deploy | Tells the CLI which project |
| `SUPABASE_ACCESS_TOKEN` | Secret | Deploy | Signs the CLI in |
| `SUPABASE_DB_PASSWORD` | Secret | Deploy | Database password for the CLI |
| `SUPABASE_DB_URL` | Secret | Deploy, backup | Session pooler address, with the password in it |
| `CLOUDFLARE_API_TOKEN` | Secret | Deploy | Uploads the app |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | Deploy | Which Cloudflare account |
| `BACKUP_PASSPHRASE` | Secret | Backup | Encrypts the weekly dump. Without it a backup cannot be opened |

## Supabase Edge Function

In **Edge Functions, Secrets**. Read by `send-push`.

| Name | You set it? | For |
| --- | --- | --- |
| `VAPID_PUBLIC_KEY` | Yes | Same public key as in the app |
| `VAPID_PRIVATE_KEY` | Yes | Signs each push. It lives here and nowhere else |
| `VAPID_SUBJECT` | Yes | A `mailto:` contact for the push services |
| `CRON_SECRET` | Yes | Proves the call came from our cron job |
| `SUPABASE_URL` | No, Supabase provides it | Address of the project |
| `SUPABASE_SERVICE_ROLE_KEY` | No, Supabase provides it | Lets the function plan messages for all users |

## Supabase Vault

Set by `supabase/schedule.sql` and read by the cron job.

| Name | For |
| --- | --- |
| `project_url` | Address of the push function |
| `cron_secret` | Must be the same as `CRON_SECRET` above |

## Changing a key

| Key | What to do |
| --- | --- |
| Database password | Reset it in Supabase, then update `SUPABASE_DB_PASSWORD` and `SUPABASE_DB_URL` |
| Access token | Make a new one, update `SUPABASE_ACCESS_TOKEN`, delete the old one |
| `CRON_SECRET` | Update it in the function secrets and in the Vault together |
| VAPID keys | Update all three places and deploy. Every device must turn reminders on again |

## Components

| Component | What it does here | Settings |
| --- | --- | --- |
| Supabase Postgres | Stores the data and enforces every rule | `supabase/migrations/` |
| Supabase Auth | Google sign-in and sessions | Dashboard, **Authentication** |
| Supabase Edge Functions | Runs `send-push` | `supabase/config.toml` |
| pg_cron and pg_net | Start the jobs and call the function | `supabase/schedule.sql` |
| Cloudflare Workers | Serves the app and its security headers | `wrangler.toml`, `public/_headers` |
| Google Cloud | Sign-in consent screen and OAuth client | Google Cloud console |
| GitHub Actions | Test, deploy, keep-alive, backup | `.github/workflows/` |
| GitHub Pages | These docs | `docs/_config.yml` |

### Scheduled work

| Job | Runs in | When | What it does |
| --- | --- | --- | --- |
| `push-every-5-min` | pg_cron | Every 5 minutes | Calls `send-push` |
| `settle-days` | pg_cron | Every 15 minutes | Settles days past their noon cut-off |
| `weekly-gems` | pg_cron | Every 15 minutes | Gives the Monday gem in each time zone |
| Keep Supabase awake | GitHub | Daily, 06:17 UTC | Calls `keepalive` |
| Weekly encrypted backup | GitHub | Sundays, 03:41 UTC | Dumps and encrypts the data |

### Kept on the phone

| What | Where |
| --- | --- |
| Sets not sent yet | IndexedDB, `steppingstones` |
| Last status, theme, last amounts, body details | Local storage. Body details are removed at sign-out |
| App files for offline use | Service worker cache |

Next: [Contributing](contributing.md)
