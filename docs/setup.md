---
title: Setup
nav_order: 7
---

# Setup
{: .no_toc }

This page takes you from a clone to a live app on free plans. Allow about an hour. To look at the app only, use [demo mode](index.md#try-it-in-two-minutes), which needs no accounts.

1. TOC
{:toc}

{: .warning }
> Keys belong in GitHub Secrets, Supabase secrets or a password manager. Never put them in the repository, an issue or a chat.

## Where everything runs

| Part | Where | How to open it |
| --- | --- | --- |
| Database | Supabase project `steppingstones`, Postgres. This guide uses the London region | Supabase dashboard, **Table Editor** or **SQL Editor** |
| Users | The same Supabase project | **Authentication, Users** |
| Push function | The same Supabase project | **Edge Functions, send-push** |
| App files | Cloudflare Workers, a worker named `app` | Cloudflare dashboard, **Workers & Pages** |
| Google sign-in | A Google Cloud project | Google Cloud console, **Google Auth Platform** |
| Tests, deploys, backups | GitHub | Repository, **Actions** |

## 1. Create the database

1. Sign up at [supabase.com](https://supabase.com) on the Free plan and create a project named `steppingstones`. Choose a strong database password and save it in your password manager.
2. In **Project Settings, General**, note the project ref.
3. In **Project Settings, API Keys**, copy the publishable key. The project URL is `https://YOUR-PROJECT-REF.supabase.co`.
4. In your account's **Access Tokens** page, make a token for GitHub to deploy with.

## 2. Turn on Google sign-in

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and set up the consent screen as **External**. Use only the `openid`, `email` and `profile` scopes.
2. Create an OAuth client of type **Web application**:
   - Authorised JavaScript origins: your app address and `http://localhost:5173`
   - Authorised redirect URI: `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`
3. In Supabase, open **Authentication, Sign In / Providers, Google**, turn it on and paste the client ID and secret.
4. In **Authentication, URL Configuration**, set **Site URL** to your app address. Add redirect URLs for that address ending in `/` and `/**`, plus `http://localhost:5173/**`.

## 3. Make the push keys

```bash
npm install
npm run gen:vapid       # prints a public and a private key
openssl rand -hex 24    # prints a CRON_SECRET
```

## 4. Set up the database and push function

```bash
npm install -g supabase
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase db push
supabase functions deploy send-push --no-verify-jwt
```

In Supabase, open **Edge Functions, Secrets** and add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (such as `mailto:you@example.com`) and `CRON_SECRET`.

## 5. Connect Cloudflare and GitHub

1. Sign up at [cloudflare.com](https://www.cloudflare.com), open **Workers & Pages** once, and note your account ID.
2. Create an API token with the **Edit Cloudflare Workers** template.
3. Fork the repository, or push it to your own.
4. In **Settings, Secrets and variables, Actions**, add the values listed under [GitHub](configuration.md#github). Watch which are variables and which are secrets.
5. Run **Actions, Test and deploy**. The app appears at `https://app.YOUR-SUBDOMAIN.workers.dev`.
6. Put that address into Google Cloud and Supabase if you had not yet (step 2).

{: .note }
> The backup workflow stores its file as a GitHub artifact. In a public repository, anyone signed in to GitHub can download artifacts, so only the passphrase protects them. Use a private repository for the backups, or a long random passphrase.

## 6. Turn on the scheduled jobs

Open `supabase/schedule.sql`, replace the two placeholders, and run it once in the Supabase **SQL Editor**. Do not commit the filled-in file. Then check it:

```sql
select jobname, schedule from cron.job;   -- 3 jobs
select status, start_time from cron.job_run_details order by start_time desc limit 10;
```

## 7. Work on it locally

Copy `.env.example` to `.env.local` and fill in the three values, then run `npm run dev`. Leave them empty for demo mode.

{: .warning }
> With real values, your local app uses the live database. Use demo mode or a second Supabase project for experiments.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server at `http://localhost:5173` |
| `npm test` | All tests, including the database rules |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build in `dist/` |

## Adding new users

People add themselves. You do not create accounts for them.

```mermaid
flowchart LR
  mode{"Google app status"} -->|Testing| add["Add their Gmail under<br/>Audience, Test users"]
  mode -->|In production| send
  add --> send["Send them the app link<br/>or an invite from Friends"]
  send --> sign["They sign in with Google"]
  sign --> prof["complete_signup()<br/>creates their profile"]
```

1. **Check the Google app status.** In Google Cloud, open **Google Auth Platform, Audience**. While it says **Testing**, only listed test users can sign in, up to 100. Add their Gmail address there, or publish the app so anyone with a Google account can.
2. **Send a link.** In the app, open **Friends**, add a friend and share the link. It carries a code that connects you both. A plain link to the app also works.
3. **They sign in and pick a name.** Their row appears in **Authentication, Users** and in the `profiles` table.

To remove someone, they can use **Menu, Data and account, Delete my account**. As the owner, you can delete them in **Authentication, Users**, and all their rows go with them.

To stop new sign-ups, turn off new user sign-ups in the Supabase **Authentication** settings.

## If something goes wrong

| Symptom | Check |
| --- | --- |
| "Unsupported provider" on sign-in | Google is not turned on in Supabase (step 2.3) |
| Google says access is blocked | The person is not a test user yet |
| Sign-in returns to the login screen | Redirect URLs in Google Cloud and Supabase (step 2) |
| The live app shows demo mode | The three build variables are missing in GitHub. Add them and deploy again |
| No reminders | `cron.job_run_details`, then the `send-push` logs. A 401 means `CRON_SECRET` differs between the function and the Vault |
| iPhone asks to install first | Reminders work only from the Home Screen app, on iOS 16.4 or later |
| Project paused | Restore it in the Supabase dashboard, then run **Keep Supabase awake** in Actions |

Next: [Configuration](configuration.md)
