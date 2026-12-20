-- Streak, gem and points rules, and the logging functions the app calls.
-- The server decides all of this, so a phone's clock cannot change a streak.

-- ------------------------------------------------------------------ helpers
create function internal.tz_of(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select timezone from public.profiles where user_id = p_user $$;

create function internal.local_today(p_user uuid) returns date
language sql stable security definer set search_path = public, internal as $$
  select (internal.clock() at time zone internal.tz_of(p_user))::date $$;

-- A day can be logged until noon the next day. At noon it is settled.
create function internal.day_cutoff(p_date date, p_tz text) returns timestamptz
language sql stable as $$
  select ((p_date + 1)::timestamp + interval '12 hours') at time zone p_tz $$;

create function internal.monday_of(p_date date) returns date
language sql immutable as $$ select (date_trunc('week', p_date::timestamp))::date $$;

-- A time zone change takes effect the next local day, so travel cannot skip or repeat a day.
create function internal.refresh_tz(p_user uuid) returns void
language plpgsql security definer set search_path = public, internal as $$
declare pr public.profiles;
begin
  select * into pr from public.profiles where user_id = p_user;
  if found and pr.pending_tz is not null
     and (internal.clock() at time zone pr.timezone)::date > pr.pending_after then
    update public.profiles set timezone = pending_tz, pending_tz = null, pending_after = null
    where user_id = p_user;
  end if;
end $$;

create function internal.points_of(p_exercise text, p_value numeric, p_date date) returns numeric
language sql stable as $$
  select p_value / e.per_units * e.points
  from public.exercises e
  where e.id = p_exercise and e.valid_from <= p_date
  order by e.valid_from desc limit 1 $$;

-- Points for one day, capped at 100.
create function internal.day_points(p_user uuid, p_date date) returns numeric
language sql stable security definer set search_path = public, internal as $$
  select round(least(100, coalesce(sum(internal.points_of(s.exercise_id, s.value, s.local_date)), 0)), 1)
  from public.workout_sets s where s.user_id = p_user and s.local_date = p_date $$;

-- The exercise that earned the most points that day (it picks the stone).
create function internal.day_top(p_user uuid, p_date date) returns text
language sql stable security definer set search_path = public, internal as $$
  select exercise_id from (
    select s.exercise_id, sum(internal.points_of(s.exercise_id, s.value, s.local_date)) p
    from public.workout_sets s where s.user_id = p_user and s.local_date = p_date
    group by s.exercise_id) t
  order by p desc, exercise_id limit 1 $$;

create function internal.gem_balance(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(change), 0)::int from public.gem_ledger where user_id = p_user $$;

-- Gems that may cover day p_date. A gem cannot cover a day before it was earned.
create function internal.gems_usable(p_user uuid, p_date date) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(change) filter (where change < 0 or earned_on <= p_date), 0)::int
  from public.gem_ledger where user_id = p_user $$;

-- Gems the user will get back because they logged on a day they had paused.
create function internal.gems_refundable(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.planned_pauses pp
  where pp.user_id = p_user
    and exists (select 1 from public.workout_sets s where s.user_id = p_user and s.local_date = pp.local_date) $$;

-- ------------------------------------------------------------------ settling
-- Settles every day whose noon cut-off has passed. Safe to run any number of times.
create function internal.settle_user(p_user uuid) returns int
language plpgsql security definer set search_path = public, internal as $$
declare
  pr public.profiles;
  d date; last_d date; prev int; n int := 0;
  v_logged boolean; v_paused boolean; bal int;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  perform internal.refresh_tz(p_user);
  select * into pr from public.profiles where user_id = p_user;
  if not found then return 0; end if;

  select max(local_date) into last_d from public.day_results where user_id = p_user;
  d := coalesce(last_d + 1, pr.joined_on);

  while internal.day_cutoff(d, pr.timezone) <= internal.clock() loop
    prev := coalesce((select streak_after from public.day_results
                      where user_id = p_user and local_date = d - 1), 0);
    v_logged := exists (select 1 from public.workout_sets where user_id = p_user and local_date = d);
    v_paused := exists (select 1 from public.planned_pauses where user_id = p_user and local_date = d);

    if v_logged then
      -- A settled day with a log adds 1. A pause on this day is given back.
      if v_paused then
        bal := internal.gem_balance(p_user);
        insert into public.gem_ledger (user_id, change, reason, earned_on, covers_date)
        values (p_user, case when bal < 4 then 1 else 0 end, 'refund', d, d);
        delete from public.planned_pauses where user_id = p_user and local_date = d;
      end if;
      insert into public.day_results (user_id, local_date, status, streak_after, points, top_exercise)
      values (p_user, d, 'logged', prev + 1, internal.day_points(p_user, d), internal.day_top(p_user, d))
      on conflict do nothing;
    elsif v_paused then
      -- Planned pause: the gem was set aside when the pause was made. Streak holds.
      delete from public.planned_pauses where user_id = p_user and local_date = d;
      insert into public.day_results (user_id, local_date, status, gem_kind, streak_after)
      values (p_user, d, 'gem', 'pause', prev) on conflict do nothing;
    elsif pr.auto_protect and internal.gems_usable(p_user, d) >= 1 then
      insert into public.gem_ledger (user_id, change, reason, earned_on, covers_date)
      values (p_user, -1, 'auto', d, d);
      insert into public.day_results (user_id, local_date, status, gem_kind, streak_after)
      values (p_user, d, 'gem', 'auto', prev) on conflict do nothing;
    else
      insert into public.day_results (user_id, local_date, status, streak_after)
      values (p_user, d, 'missed', 0) on conflict do nothing;
    end if;
    n := n + 1;
    d := d + 1;
  end loop;
  return n;
end $$;

create function internal.settle_all() returns int
language plpgsql security definer set search_path = public, internal as $$
declare r record; n int := 0;
begin
  for r in select user_id from public.profiles loop
    n := n + internal.settle_user(r.user_id);
  end loop;
  return n;
end $$;

-- One gem at sign-up, then one every Monday. The balance is capped at 4.
create function internal.grant_weekly_gems() returns int
language plpgsql security definer set search_path = public, internal as $$
declare r record; ws date; bal int; n int := 0;
begin
  for r in select user_id, timezone from public.profiles loop
    ws := internal.monday_of((internal.clock() at time zone r.timezone)::date);
    if not exists (select 1 from public.gem_ledger where user_id = r.user_id and week_start = ws) then
      bal := internal.gem_balance(r.user_id);
      insert into public.gem_ledger (user_id, change, reason, earned_on, week_start)
      values (r.user_id, case when bal < 4 then 1 else 0 end, 'weekly', ws, ws);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- The streak as it stands right now: settled streak plus open days, without writing anything.
create function internal.streak_now(p_user uuid) returns int
language plpgsql stable security definer set search_path = public, internal as $$
declare
  pr public.profiles; d date; last_d date; s int; today date;
begin
  select * into pr from public.profiles where user_id = p_user;
  if not found then return 0; end if;
  today := (internal.clock() at time zone pr.timezone)::date;
  select local_date, streak_after into last_d, s
  from public.day_results where user_id = p_user order by local_date desc limit 1;
  s := coalesce(s, 0);
  d := coalesce(last_d + 1, pr.joined_on);
  while d <= today loop
    if exists (select 1 from public.workout_sets where user_id = p_user and local_date = d) then
      s := s + 1;
    elsif exists (select 1 from public.planned_pauses where user_id = p_user and local_date = d) then
      null;
    elsif d = today or internal.day_cutoff(d, pr.timezone) > internal.clock() then
      null;  -- still open
    elsif pr.auto_protect and internal.gems_usable(p_user, d) >= 1 then
      null;
    else
      s := 0;
    end if;
    d := d + 1;
  end loop;
  return s;
end $$;

-- ------------------------------------------------------------------ sign-up
create function public.complete_signup(p_name text, p_avatar text default null, p_tz text default 'Europe/London')
returns jsonb language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); today date; ws date;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_tz) then
    raise exception 'Unknown time zone';
  end if;
  if not exists (select 1 from public.profiles where user_id = uid) then
    today := (internal.clock() at time zone p_tz)::date;
    ws := internal.monday_of(today);
    insert into public.profiles (user_id, display_name, avatar_url, timezone, joined_on)
    values (uid, left(trim(p_name), 30), p_avatar, p_tz, today);
    insert into public.notification_prefs (user_id) values (uid);
    insert into public.gem_ledger (user_id, change, reason, earned_on, week_start)
    values (uid, 1, 'signup', today, ws);
  end if;
  return public.get_status();
end $$;

create function public.save_profile(
  p_name text default null, p_avatar text default null, p_tz text default null,
  p_share_totals boolean default null, p_auto_protect boolean default null)
returns jsonb language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); pr public.profiles;
begin
  select * into pr from public.profiles where user_id = uid;
  if not found then raise exception 'Finish sign-up first'; end if;
  if p_name is not null and char_length(trim(p_name)) between 1 and 30 then
    update public.profiles set display_name = trim(p_name) where user_id = uid;
  end if;
  if p_avatar is not null then
    update public.profiles set avatar_url = nullif(p_avatar, '') where user_id = uid;
  end if;
  if p_share_totals is not null then
    update public.profiles set share_totals = p_share_totals where user_id = uid;
  end if;
  if p_auto_protect is not null then
    update public.profiles set auto_protect = p_auto_protect where user_id = uid;
  end if;
  if p_tz is not null and p_tz <> pr.timezone then
    if not exists (select 1 from pg_timezone_names where name = p_tz) then
      raise exception 'Unknown time zone';
    end if;
    update public.profiles
    set pending_tz = p_tz, pending_after = (internal.clock() at time zone pr.timezone)::date
    where user_id = uid;
  end if;
  return public.get_status();
end $$;

-- ------------------------------------------------------------------ logging
create function internal.day_is_open(p_user uuid, p_date date) returns boolean
language plpgsql stable security definer set search_path = public, internal as $$
declare tz text := internal.tz_of(p_user); today date := internal.local_today(p_user);
begin
  return p_date = today
      or (p_date = today - 1 and internal.day_cutoff(p_date, tz) > internal.clock());
end $$;

create function public.log_set(p_id uuid, p_exercise text, p_value numeric, p_local_date date)
returns jsonb language plpgsql security definer set search_path = public, internal as $$
declare
  uid uuid := auth.uid(); ex public.exercises; v numeric; total numeric; owner uuid; pr public.profiles;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into pr from public.profiles where user_id = uid;
  if not found then raise exception 'Finish sign-up first'; end if;

  -- sending the same set twice saves it once
  select user_id into owner from public.workout_sets where id = p_id;
  if found then
    if owner = uid then return jsonb_build_object('ok', true, 'duplicate', true); end if;
    raise exception 'That set ID is taken';
  end if;

  if not internal.day_is_open(uid, p_local_date) or p_local_date < pr.joined_on then
    raise exception 'That day is closed. Only today, and yesterday until noon, can be changed.';
  end if;

  select * into ex from public.exercises
  where id = p_exercise and valid_from <= p_local_date order by valid_from desc limit 1;
  if not found then raise exception 'Unknown exercise'; end if;

  v := case when ex.id = 'walk' then round(p_value, 1) else round(p_value) end;
  if v is null or v <= 0 then raise exception 'Enter an amount above zero'; end if;

  select coalesce(sum(value), 0) into total from public.workout_sets
  where user_id = uid and exercise_id = ex.id and local_date = p_local_date;
  if total + v > ex.max_per_day then
    raise exception 'That is over the daily limit of % %', ex.max_per_day, ex.unit;
  end if;
  if (select count(*) from public.workout_sets where user_id = uid and local_date = p_local_date) >= 200 then
    raise exception 'Too many sets today';
  end if;

  insert into public.workout_sets (id, user_id, exercise_id, local_date, set_no, value, logged_at)
  select p_id, uid, ex.id, p_local_date, count(*) + 1, v, internal.clock()
  from public.workout_sets where user_id = uid and exercise_id = ex.id and local_date = p_local_date;
  return jsonb_build_object('ok', true, 'duplicate', false);
end $$;

create function public.update_set(p_id uuid, p_value numeric)
returns jsonb language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); s public.workout_sets; ex public.exercises; v numeric; total numeric;
begin
  select * into s from public.workout_sets where id = p_id and user_id = uid;
  if not found then raise exception 'Set not found'; end if;
  if not internal.day_is_open(uid, s.local_date) then raise exception 'That day is closed'; end if;
  select * into ex from public.exercises
  where id = s.exercise_id and valid_from <= s.local_date order by valid_from desc limit 1;
  v := case when ex.id = 'walk' then round(p_value, 1) else round(p_value) end;
  if v is null or v <= 0 then raise exception 'Enter an amount above zero'; end if;
  select coalesce(sum(value), 0) into total from public.workout_sets
  where user_id = uid and exercise_id = s.exercise_id and local_date = s.local_date and id <> p_id;
  if total + v > ex.max_per_day then raise exception 'That is over the daily limit of % %', ex.max_per_day, ex.unit; end if;
  update public.workout_sets set value = v where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create function public.delete_set(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); s public.workout_sets;
begin
  select * into s from public.workout_sets where id = p_id and user_id = uid;
  if not found then return jsonb_build_object('ok', true); end if;
  if not internal.day_is_open(uid, s.local_date) then raise exception 'That day is closed'; end if;
  delete from public.workout_sets where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------------ gems and pauses
create function public.plan_pause(p_date date)
returns jsonb language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); today date;
begin
  if not exists (select 1 from public.profiles where user_id = uid) then raise exception 'Finish sign-up first'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  today := internal.local_today(uid);
  if p_date < today or p_date > today + 7 then raise exception 'Pick today or any of the next 7 days'; end if;
  if exists (select 1 from public.planned_pauses where user_id = uid and local_date = p_date) then
    return public.get_status();
  end if;
  if exists (select 1 from public.workout_sets where user_id = uid and local_date = p_date) then
    raise exception 'You already logged that day';
  end if;
  if internal.gems_usable(uid, p_date) < 1 then raise exception 'No gem available for that day'; end if;
  insert into public.gem_ledger (user_id, change, reason, earned_on, covers_date)
  values (uid, -1, 'pause', p_date, p_date);
  insert into public.planned_pauses (user_id, local_date) values (uid, p_date);
  return public.get_status();
end $$;

create function public.cancel_pause(p_date date)
returns jsonb language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); today date;
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  today := internal.local_today(uid);
  if p_date < today then raise exception 'That day has passed'; end if;
  if exists (select 1 from public.planned_pauses where user_id = uid and local_date = p_date) then
    delete from public.planned_pauses where user_id = uid and local_date = p_date;
    insert into public.gem_ledger (user_id, change, reason, earned_on, covers_date)
    values (uid, 1, 'refund', p_date, p_date);
  end if;
  return public.get_status();
end $$;

-- ------------------------------------------------------------------ reading state
create function public.get_status() returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare
  uid uuid := auth.uid(); pr public.profiles; today date; cur int; logged boolean; paused boolean;
  best int; res jsonb;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into pr from public.profiles where user_id = uid;
  if not found then
    return jsonb_build_object('profile', null, 'server_time', internal.clock());
  end if;
  perform internal.settle_user(uid);
  select * into pr from public.profiles where user_id = uid;
  today := (internal.clock() at time zone pr.timezone)::date;
  cur := internal.streak_now(uid);
  logged := exists (select 1 from public.workout_sets where user_id = uid and local_date = today);
  paused := exists (select 1 from public.planned_pauses where user_id = uid and local_date = today);
  select greatest(coalesce(max(streak_after), 0), cur) into best from public.day_results where user_id = uid;

  res := jsonb_build_object(
    'profile', jsonb_build_object(
      'user_id', pr.user_id, 'display_name', pr.display_name, 'avatar_url', pr.avatar_url,
      'timezone', pr.timezone, 'pending_tz', pr.pending_tz, 'share_totals', pr.share_totals,
      'auto_protect', pr.auto_protect, 'joined_on', pr.joined_on),
    'server_time', internal.clock(),
    'today', today,
    'yesterday_open', internal.day_is_open(uid, today - 1) and today - 1 >= pr.joined_on,
    'streak', jsonb_build_object(
      'current', cur, 'longest', best, 'logged_today', logged, 'paused_today', paused,
      'at_risk', (cur > 0 and not logged and not paused),
      'yesterday_rescue',
        (today - 1 >= pr.joined_on
         and internal.day_is_open(uid, today - 1)
         and not exists (select 1 from public.workout_sets where user_id = uid and local_date = today - 1)
         and not exists (select 1 from public.planned_pauses where user_id = uid and local_date = today - 1)
         and not (pr.auto_protect and internal.gems_usable(uid, today - 1) >= 1))),
    'gems', jsonb_build_object(
      'balance', internal.gem_balance(uid) + internal.gems_refundable(uid), 'cap', 4),
    'sets', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'exercise', s.exercise_id, 'value', s.value, 'local_date', s.local_date,
        'set_no', s.set_no, 'logged_at', s.logged_at) order by s.logged_at, s.set_no)
      from public.workout_sets s where s.user_id = uid and s.local_date >= today - 1), '[]'),
    'days', coalesce((select jsonb_agg(jsonb_build_object(
        'date', r.local_date, 'status', r.status, 'gem_kind', r.gem_kind,
        'streak_after', r.streak_after, 'points', r.points, 'top', r.top_exercise) order by r.local_date)
      from public.day_results r where r.user_id = uid and r.local_date >= today - 120), '[]'),
    'pauses', coalesce((select jsonb_agg(local_date order by local_date)
      from public.planned_pauses where user_id = uid), '[]'),
    'exercises', (select jsonb_agg(jsonb_build_object(
        'id', e.id, 'name', e.name, 'unit', e.unit, 'points', e.points, 'per_units', e.per_units,
        'max_per_day', e.max_per_day) order by e.id)
      from public.exercises e where e.valid_from = (
        select max(valid_from) from public.exercises x where x.id = e.id and x.valid_from <= today)),
    'schedule', coalesce((select jsonb_agg(jsonb_build_object('weekday', weekday,
        'time', to_char(workout_time, 'HH24:MI')) order by weekday)
      from public.schedules where user_id = uid), '[]'),
    'prefs', (select jsonb_build_object('tone', tone, 'quiet_start', to_char(quiet_start, 'HH24:MI'),
        'quiet_end', to_char(quiet_end, 'HH24:MI'), 'types_on', types_on)
      from public.notification_prefs where user_id = uid),
    'push_devices', (select count(*) from public.push_subscriptions where user_id = uid),
    'friend_count', (select count(*) from public.friendships
      where status = 'active' and (user_a = uid or user_b = uid))
  );
  return res;
end $$;

-- Weekly totals (last N weeks), personal bests and longest streak.
create function public.get_progress(p_weeks int default 12) returns jsonb
language plpgsql stable security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); today date; ws date;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  today := internal.local_today(uid);
  ws := internal.monday_of(today) - 7 * (greatest(1, least(p_weeks, 52)) - 1);
  return jsonb_build_object(
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object('week_start', w.week_start, 'totals', w.totals) order by w.week_start)
      from (
        select g.week_start,
               coalesce((select jsonb_object_agg(t.exercise_id, t.total) from (
                  select s.exercise_id, sum(s.value) total from public.workout_sets s
                  where s.user_id = uid and s.local_date >= g.week_start and s.local_date < g.week_start + 7
                  group by s.exercise_id) t), '{}') totals
        from generate_series(ws::timestamp, internal.monday_of(today)::timestamp, interval '7 days') gs(d),
             lateral (select gs.d::date week_start) g) w), '[]'),
    'bests', coalesce((select jsonb_object_agg(b.exercise_id, b.best) from (
        select exercise_id, max(day_total) best from (
          select exercise_id, local_date, sum(value) day_total from public.workout_sets
          where user_id = uid group by exercise_id, local_date) x group by exercise_id) b), '{}'),
    'longest_streak', greatest(coalesce((select max(streak_after) from public.day_results where user_id = uid), 0),
                               internal.streak_now(uid)),
    'logged_days', (select count(*) from public.day_results where user_id = uid and status = 'logged')
  );
end $$;

-- ------------------------------------------------------------------ settings
create function public.save_schedule(p_times jsonb) returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); r record;
begin
  -- p_times: {"1": "07:30", "2": "07:30", ...} or null to clear a day
  if not exists (select 1 from public.profiles where user_id = uid) then raise exception 'Finish sign-up first'; end if;
  for r in select key, value from jsonb_each_text(p_times) loop
    if r.key::int not between 1 and 7 then raise exception 'Bad weekday'; end if;
    if r.value is null or r.value = '' then
      delete from public.schedules where user_id = uid and weekday = r.key::int;
    else
      insert into public.schedules (user_id, weekday, workout_time) values (uid, r.key::int, r.value::time)
      on conflict (user_id, weekday) do update set workout_time = excluded.workout_time;
    end if;
  end loop;
  return public.get_status();
end $$;

create function public.save_prefs(p_tone text default null, p_quiet_start text default null,
  p_quiet_end text default null, p_types_on text[] default null) returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid();
begin
  if not exists (select 1 from public.profiles where user_id = uid) then raise exception 'Finish sign-up first'; end if;
  update public.notification_prefs set
    tone = coalesce(p_tone, tone),
    quiet_start = coalesce(p_quiet_start::time, quiet_start),
    quiet_end = coalesce(p_quiet_end::time, quiet_end),
    types_on = coalesce(p_types_on, types_on)
  where user_id = uid;
  return public.get_status();
end $$;

create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns jsonb language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid();
begin
  if not exists (select 1 from public.profiles where user_id = uid) then raise exception 'Finish sign-up first'; end if;
  if p_endpoint !~ '^https://' then raise exception 'Bad push address'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (uid, p_endpoint, p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = uid, p256dh = excluded.p256dh, auth = excluded.auth;
  return jsonb_build_object('ok', true);
end $$;

create function public.remove_push_subscription(p_endpoint text) returns jsonb
language sql security definer set search_path = public as $$
  with d as (delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid() returning 1)
  select jsonb_build_object('ok', true) $$;

-- ------------------------------------------------------------------ grants
do $$
declare f text;
begin
  foreach f in array array[
    'complete_signup(text,text,text)', 'save_profile(text,text,text,boolean,boolean)',
    'log_set(uuid,text,numeric,date)', 'update_set(uuid,numeric)', 'delete_set(uuid)',
    'plan_pause(date)', 'cancel_pause(date)', 'get_status()', 'get_progress(int)',
    'save_schedule(jsonb)', 'save_prefs(text,text,text,text[])',
    'save_push_subscription(text,text,text,text)', 'remove_push_subscription(text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
