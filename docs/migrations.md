---
title: Database migrations
nav_order: 6
---

# Database migrations
{: .no_toc }

1. TOC
{:toc}

## The tools

| Tool | Used for |
| --- | --- |
| [Supabase CLI](https://supabase.com/docs/guides/cli) | Applies the migrations with `supabase db push` |
| Plain SQL files | The migrations, in `supabase/migrations/`. There is no ORM |
| [PGlite](https://pglite.dev) with Vitest | Runs every migration on a real Postgres inside the tests |
| GitHub Actions | Applies new migrations to the live database on a push to `master` |

The CLI records what it has applied in `supabase_migrations.schema_migrations` in the database. `supabase db push` runs only the files that are not in that table, in order of their number.

## What each file does

| File | Contents |
| --- | --- |
| `0001_schema.sql` | Tables, indexes, row level security, the clock |
| `0002_rules.sql` | Streaks, gems, points, logging, status, progress, settings |
| `0003_social.sql` | Friends, invites, weekly board, nudges |
| `0004_notifications.sql` | Which reminders are due, and their results |
| `0005_account.sql` | Data download and account deletion |
| `0006_content.sql` | Exercise points and the first reminder messages |
| `0007_keepalive.sql` | The small function behind the daily ping |
| `0008_body.sql` | Units, height, weight and calorie settings |
| `0009_messages.sql` | New reminder messages, each with its own title |

`supabase/schedule.sql` is not a migration. It holds a secret when it is run, so it is run once by hand in the SQL Editor. See [Setup](setup.md#6-turn-on-the-scheduled-jobs).

## From file to live database

```mermaid
flowchart LR
  write["Add 0010_name.sql"] --> tests["npm test<br/>applies all files to PGlite"]
  tests --> pr["Pull request<br/>tests run again"]
  pr --> merge["Merge to master"]
  merge --> push["supabase db push"]
  push --> live[("Live database")]
  live --> table["Recorded in<br/>schema_migrations"]
```

## Adding a migration

1. Create the next number by hand, such as `supabase/migrations/0010_goals.sql`. `supabase migration new` names files by timestamp, which does not match the numbers used here.
2. Write the SQL.
3. Add a test in `tests/db/`.
4. Run `npm test`.
5. Merge to `master`. The deploy applies it before the new app goes out.

A new table needs row level security and no write access:

```sql
create table public.goals (
  user_id  uuid primary key references public.profiles (user_id) on delete cascade,
  per_week int not null check (per_week between 1 and 7)
);
alter table public.goals enable row level security;
revoke all on public.goals from anon, authenticated;
grant select on public.goals to authenticated;
create policy own_goals on public.goals for select to authenticated using (user_id = auth.uid());
```

A new function for the app needs its own grant, because functions are closed by default:

```sql
revoke all on function public.save_goal(int) from public, anon;
grant execute on function public.save_goal(int) to authenticated;
```

If the table holds personal data, add it to `export_my_data()` too.

## Rules

- **Never edit a file that has been applied.** The CLI will not run it again. Add a new one, and use `create or replace function` to change a function.
- **There are no down migrations.** To undo a change, write a new migration that reverses it.
- **Keep the old app working.** The database changes a few minutes before the new app is live, and an installed app can be a version behind. Add first, and remove in a later release.
- **Back up before a risky change.** Run the backup workflow from the Actions tab.

## Checking the live state

```bash
supabase migration list     # local files next to what the live database has
supabase db push --dry-run  # what would run, without running it
```

## Backups

The free Supabase plan has no automatic backups. A weekly workflow dumps the app's tables and the sign-in identities, encrypts the file with `BACKUP_PASSPHRASE`, and keeps it for 90 days. To test a restore, use an empty project:

```bash
supabase db push
./scripts/restore-backup.sh steppingstones-DATE.dump.gpg "postgresql://..."
```

Next: [Setup](setup.md)
