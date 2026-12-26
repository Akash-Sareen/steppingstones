# Setup

You create four free accounts, paste a few values, and push to GitHub. Allow about an hour. Nothing here costs money. If any page asks for a card, stop and check you picked the free plan.

The [documentation site](https://akash-sareen.github.io/steppingstones/) explains each part and every setting.

Keep a scratch note open. You will collect these values as you go:

| Name | Where it comes from | Where it goes |
| --- | --- | --- |
| Project ref and URL | Supabase | GitHub variables, Google Cloud |
| Publishable key | Supabase | GitHub variable |
| Database password | You choose it in step 1 | GitHub secret |
| Access token | Supabase | GitHub secret |
| Google client ID and secret | Google Cloud | Supabase |
| VAPID public and private keys | `npm run gen:vapid` | Public: GitHub variable. Private: Supabase only |
| CRON_SECRET | `openssl rand -hex 24` | Supabase function secret, and the Vault in step 6 |
| Cloudflare token and account ID | Cloudflare | GitHub secrets |
| Backup passphrase | You choose it | GitHub secret (and your password manager) |

Never put the VAPID private key, the Supabase secret key, or any password in the repository or in `.env` files that get committed. `.gitignore` already blocks `.env` files.

## 1. Supabase project

1. Sign up at supabase.com and create an organisation on the **Free** plan.
2. New project. Name it `steppingstones`. Pick the **London (eu-west-2)** region, which is close to the UK and fine from India. Choose a strong database password and save it in your password manager.
3. When it is ready, open **Project Settings, General** and note the **Project ref** (the part before `.supabase.co`).
4. Open **Project Settings, API Keys** and copy the **Project URL** and the **publishable key** (starts `sb_publishable_`). These two are safe to ship in the app. Do not copy the secret key anywhere.
5. Open your account's **Access Tokens** page and make a token named `github-deploy`. Save it.

## 2. Google sign-in

1. Go to console.cloud.google.com and create a project called `SteppingStones`.
2. **APIs & Services, OAuth consent screen**: choose External, app name `SteppingStones`, your email as support and developer contact. Scopes: only `openid`, `email`, `profile`. Add yourself and your friends as **test users** while the app is in Testing. Publishing the app later removes that limit, and for these basic scopes Google does not require a review.
3. **Credentials, Create credentials, OAuth client ID**, type **Web application**.
   - Authorised JavaScript origins: your app address from step 5 (you can add it later) and `http://localhost:5173`.
   - Authorised redirect URI: `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`
4. Copy the **client ID** and **client secret**.
5. In Supabase, **Authentication, Sign In / Providers, Google**: turn it on and paste both values.
6. In Supabase, **Authentication, URL Configuration**: set **Site URL** to your app address (step 5) and add redirect URLs for that address with `/` and `/**`, plus `http://localhost:5173/**` for local work.

## 3. Keys for push

On your Mac, in this folder:

```bash
npm install
npm run gen:vapid
openssl rand -hex 24
```

The first command prints a public and a private VAPID key. The second prints a random `CRON_SECRET`. Save all three.

## 4. Supabase CLI and database

```bash
npm install -g supabase     # or: brew install supabase/tap/supabase
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase db push            # applies all the migrations
```

Then give the push function its secrets (the private key goes here and nowhere else):

```bash
supabase secrets set \
  VAPID_PUBLIC_KEY="..." \
  VAPID_PRIVATE_KEY="..." \
  VAPID_SUBJECT="mailto:you@example.com" \
  CRON_SECRET="..."
supabase functions deploy send-push --no-verify-jwt
```

## 5. Cloudflare and GitHub

1. Sign up at cloudflare.com (free). Open **Workers & Pages** once so the account is set up, and note your **Account ID** from the dashboard sidebar.
2. **My Profile, API Tokens, Create Token**, use the **Edit Cloudflare Workers** template. Save the token.
3. Create a private GitHub repository and push this folder to it:

   ```bash
   git init && git add . && git commit -m "SteppingStones"
   git branch -M main
   git remote add origin git@github.com:YOUR-NAME/steppingstones.git
   git push -u origin main
   ```

4. In the repository, **Settings, Secrets and variables, Actions**.

   Variables:

   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `VAPID_PUBLIC_KEY`
   - `SUPABASE_PROJECT_REF`

   Secrets:

   - `SUPABASE_ACCESS_TOKEN`
   - `SUPABASE_DB_PASSWORD`
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - `SUPABASE_DB_URL` (for backups: Supabase, **Connect**, **Session pooler** URI, with your password filled in)
   - `BACKUP_PASSPHRASE`

5. Run **Actions, Test and deploy**. When it finishes, Cloudflare gives the app an address like `https://app.YOUR-SUBDOMAIN.workers.dev`. Put that address into Google Cloud (step 2.3) and Supabase URL Configuration (step 2.6) if you had not yet.

## 6. Turn on the schedules

Open `supabase/schedule.sql`, replace the two placeholders (project address and `CRON_SECRET`), and run it once in the Supabase **SQL Editor**. Check it worked:

```sql
select * from cron.job;                                             -- 3 jobs
select * from cron.job_run_details order by start_time desc limit 10;
```

## 7. Trial on real phones (do this before inviting friends)

1. **Android**: open the app address in Chrome, sign in, then menu, **Install app**.
2. **iPhone**: open it in Safari, **Share, Add to Home Screen**, then open it from the Home Screen and sign in there.
3. In the menu, under Reminders, turn on **Reminders on this phone**. Allow the permission.
4. Log a set. Then check a reminder arrives: set your workout time two or three minutes ahead, or look at **Edge Functions, send-push, Logs** in Supabase to see each run.
5. If iPhone sign-in from the Home Screen app fails, tell me what the screen shows. This is the one flow I could not test.

## 8. Test the restore once

Backups are only real if a restore works.

1. **Actions, Weekly encrypted backup, Run workflow.** Download the artifact.
2. Make a throwaway second Supabase project, link the CLI to it and run `supabase db push`.
3. `./scripts/restore-backup.sh steppingstones-DATE.dump.gpg "postgresql://..."`
4. Sign in there and check your streak, then delete the throwaway project.

## Day-to-day

- Push to `main` and GitHub tests, migrates the database, redeploys the function and the app.
- Gem and streak rules are in `supabase/migrations/0002_rules.sql`. Message wording is in `0006_content.sql`. To change a rule, add a new migration file with the next number (`0009_...sql`) rather than editing an old one.
- To invite friends: Friends, **Invite a friend** shares a link and a 6 character code that lasts 7 days.

## If something goes wrong

| Symptom | Check |
| --- | --- |
| "Continue with Google" returns to the login screen | Redirect URL lists in Google Cloud and Supabase (steps 2.3 and 2.6) |
| App shows demo mode online | The three build variables are empty. Check GitHub variables, then re-run the deploy |
| No reminders at all | `select * from cron.job_run_details`, then the `send-push` logs. A 401 means `CRON_SECRET` differs between the function and the Vault |
| iPhone says to install first | Reminders only work from the Home Screen app, on iOS 16.4 or later |
| Project paused | Run the **Keep Supabase awake** workflow, then restore the project in the Supabase dashboard |
