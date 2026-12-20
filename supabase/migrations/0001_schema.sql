-- SteppingStones schema. Every table has row level security on.
-- Users can only READ their own rows directly. All writes go through the
-- security definer functions in the later migrations, so a user cannot give
-- themselves gems, points or a streak through the API.

create schema if not exists internal;
revoke all on schema internal from public;

-- The clock. Production uses now(). Tests replace this one function.
create or replace function internal.clock() returns timestamptz
language sql stable as $$ select now() $$;

create table public.profiles (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  display_name   text not null check (char_length(display_name) between 1 and 30),
  avatar_url     text check (avatar_url is null or char_length(avatar_url) <= 500),
  timezone       text not null default 'Europe/London',
  pending_tz     text,          -- a time zone change waits until the next local day
  pending_after  date,          -- local date (in the old zone) on which the change was requested
  share_totals   boolean not null default true,
  auto_protect   boolean not null default true,
  joined_on      date not null, -- local date of sign-up
  created_at     timestamptz not null default now()
);

create table public.exercises (
  id         text not null check (id in ('walk', 'pushups', 'plank', 'squats')),
  valid_from date not null default date '2026-01-01',
  name       text not null,
  unit       text not null,            -- what value is stored in: km, reps, sec
  points     numeric not null,         -- points earned per `per_units`
  per_units  numeric not null default 1,
  max_per_day numeric not null,        -- rejects impossible values (L8)
  primary key (id, valid_from)
);

create table public.workout_sets (
  id           uuid primary key,       -- created on the phone, so a retry saves once
  user_id      uuid not null references public.profiles (user_id) on delete cascade,
  exercise_id  text not null check (exercise_id in ('walk', 'pushups', 'plank', 'squats')),
  local_date   date not null,
  set_no       int not null,
  value        numeric not null check (value > 0),
  logged_at    timestamptz not null default now()
);
create index workout_sets_user_date on public.workout_sets (user_id, local_date);

create table public.day_results (
  user_id       uuid not null references public.profiles (user_id) on delete cascade,
  local_date    date not null,
  status        text not null check (status in ('logged', 'gem', 'missed')),
  gem_kind      text check (gem_kind in ('pause', 'auto')),
  streak_after  int not null check (streak_after >= 0),
  points        numeric not null default 0,
  top_exercise  text,
  primary key (user_id, local_date)
);

create table public.gem_ledger (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (user_id) on delete cascade,
  change      int not null check (change between -1 and 1),
  reason      text not null check (reason in ('signup', 'weekly', 'pause', 'auto', 'refund')),
  earned_on   date not null,           -- a gem cannot cover a day before this date
  week_start  date,                    -- Monday of the week a signup/weekly gem belongs to
  covers_date date,
  created_at  timestamptz not null default now()
);
create unique index gem_one_per_week on public.gem_ledger (user_id, week_start)
  where reason in ('signup', 'weekly');
create index gem_ledger_user on public.gem_ledger (user_id);

-- The balance stays between 0 and 4.
create function internal.gem_balance_guard() returns trigger
language plpgsql as $$
declare bal int;
begin
  select coalesce(sum(change), 0) + new.change into bal
  from public.gem_ledger where user_id = new.user_id;
  if bal < 0 or bal > 4 then
    raise exception 'gem balance must stay between 0 and 4 (would be %)', bal;
  end if;
  return new;
end $$;
create trigger gem_balance_guard before insert on public.gem_ledger
  for each row execute function internal.gem_balance_guard();

create table public.planned_pauses (
  user_id    uuid not null references public.profiles (user_id) on delete cascade,
  local_date date not null,
  primary key (user_id, local_date)
);

create table public.friendships (
  user_a     uuid not null references public.profiles (user_id) on delete cascade,
  user_b     uuid not null references public.profiles (user_id) on delete cascade,
  status     text not null default 'active' check (status in ('active', 'blocked')),
  blocked_by uuid,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)              -- one row per pair
);
create index friendships_b on public.friendships (user_b);

create table public.invites (
  id          bigint generated always as identity primary key,
  code_hash   text not null unique,    -- the code itself is never stored
  inviter_id  uuid not null references public.profiles (user_id) on delete cascade,
  expires_at  timestamptz not null,
  uses_left   int not null default 10 check (uses_left >= 0)
);

create table public.invite_attempts (
  id      bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  at      timestamptz not null default now(),
  ok      boolean not null
);
create index invite_attempts_user on public.invite_attempts (user_id, at);

create table public.schedules (
  user_id      uuid not null references public.profiles (user_id) on delete cascade,
  weekday      smallint not null check (weekday between 1 and 7),   -- ISO: 1 = Monday
  workout_time time not null,
  primary key (user_id, weekday)
);

create table public.notification_prefs (
  user_id     uuid primary key references public.profiles (user_id) on delete cascade,
  tone        text not null default 'friendly' check (tone in ('friendly', 'cheeky', 'coach')),
  quiet_start time not null default '22:00',
  quiet_end   time not null default '07:00',
  types_on    text[] not null default array['workout', 'risk', 'gem', 'nudge', 'weekly']
);

create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (user_id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now(),
  last_ok_at  timestamptz
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

create table public.message_templates (
  id    int generated always as identity primary key,
  type  text not null check (type in ('workout', 'done', 'rest', 'risk', 'gem', 'nudge', 'weekly', 'weekly_top')),
  tone  text not null check (tone in ('friendly', 'cheeky', 'coach')),
  text  text not null check (char_length(text) <= 140)
);

create table public.notification_log (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (user_id) on delete cascade,
  from_user   uuid references public.profiles (user_id) on delete cascade,
  type        text not null check (type in ('workout', 'risk', 'gem', 'nudge')),
  template_id int,
  local_date  date not null,
  status      text not null default 'sent' check (status in ('pending', 'sent', 'failed')),
  body        text,
  sent_at     timestamptz
);
-- one of each scheduled type per user per day
create unique index notification_log_once on public.notification_log (user_id, type, local_date)
  where type <> 'nudge';
-- one nudge per friend per day
create unique index notification_log_nudge_once on public.notification_log (user_id, from_user, local_date)
  where type = 'nudge';

-- ---------------------------------------------------------------- security
alter table public.profiles           enable row level security;
alter table public.exercises          enable row level security;
alter table public.workout_sets       enable row level security;
alter table public.day_results        enable row level security;
alter table public.gem_ledger         enable row level security;
alter table public.planned_pauses     enable row level security;
alter table public.friendships        enable row level security;
alter table public.invites            enable row level security;
alter table public.invite_attempts    enable row level security;
alter table public.schedules          enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.message_templates  enable row level security;
alter table public.notification_log   enable row level security;

-- No direct writes for the app, ever.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- Read-only access to a user's own rows.
grant select on public.profiles, public.workout_sets, public.day_results, public.gem_ledger,
  public.planned_pauses, public.schedules, public.notification_prefs, public.push_subscriptions
  to authenticated;
grant select on public.exercises, public.message_templates to authenticated;

create policy own_profile  on public.profiles           for select to authenticated using (user_id = auth.uid());
create policy own_sets     on public.workout_sets       for select to authenticated using (user_id = auth.uid());
create policy own_days     on public.day_results        for select to authenticated using (user_id = auth.uid());
create policy own_gems     on public.gem_ledger         for select to authenticated using (user_id = auth.uid());
create policy own_pauses   on public.planned_pauses     for select to authenticated using (user_id = auth.uid());
create policy own_sched    on public.schedules          for select to authenticated using (user_id = auth.uid());
create policy own_prefs    on public.notification_prefs for select to authenticated using (user_id = auth.uid());
create policy own_subs     on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy read_ex      on public.exercises          for select to authenticated using (true);
create policy read_tpl     on public.message_templates  for select to authenticated using (true);
-- friendships, invites, invite_attempts, notification_log: no policy, so no direct access.
-- Friends see each other only through friends_overview() (migration 0003).

-- Functions run with the rights of their owner, so anon and signed-in users get
-- no execute right unless a migration grants it.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
