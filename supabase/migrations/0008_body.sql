-- Units, height, weight and calorie settings. All of it is private to its owner:
-- it never appears in friends_overview() or in notifications.

create table public.body_settings (
  user_id       uuid primary key references public.profiles (user_id) on delete cascade,
  walk_unit     text not null default 'km' check (walk_unit in ('km', 'mi', 'steps')),
  weight_unit   text not null default 'kg' check (weight_unit in ('kg', 'lb', 'st')),
  height_unit   text not null default 'cm' check (height_unit in ('cm', 'ft')),
  height_cm     int check (height_cm between 100 and 250),
  steps_per_km  int check (steps_per_km between 500 and 4000),
  calories_on   boolean not null default false,
  birth_year    int check (birth_year between 1900 and 2100),
  sex           text check (sex in ('female', 'male')),
  activity      text not null default 'sitting' check (activity in ('sitting', 'feet', 'hard'))
);

create table public.body_weights (
  user_id    uuid not null references public.profiles (user_id) on delete cascade,
  local_date date not null,
  kg         numeric(6, 2) not null check (kg between 20 and 400),
  primary key (user_id, local_date)
);

alter table public.body_settings enable row level security;
alter table public.body_weights  enable row level security;
revoke all on public.body_settings, public.body_weights from anon, authenticated;
grant select on public.body_settings, public.body_weights to authenticated;
create policy own_body    on public.body_settings for select to authenticated using (user_id = auth.uid());
create policy own_weights on public.body_weights  for select to authenticated using (user_id = auth.uid());

create function public.get_body() returns jsonb
language plpgsql stable security definer set search_path = public, internal as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  return jsonb_build_object(
    'settings', coalesce(
      (select to_jsonb(b) - 'user_id' from public.body_settings b where user_id = uid),
      jsonb_build_object('walk_unit', 'km', 'weight_unit', 'kg', 'height_unit', 'cm', 'height_cm', null,
        'steps_per_km', null, 'calories_on', false, 'birth_year', null, 'sex', null, 'activity', 'sitting')),
    'weights', coalesce((select jsonb_agg(jsonb_build_object('date', local_date, 'kg', kg) order by local_date)
      from public.body_weights where user_id = uid), '[]'));
end $$;

-- Only the keys that are sent change. A null value clears the field.
create function public.save_body(p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); b public.body_settings;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.profiles where user_id = uid) then raise exception 'Finish sign-up first'; end if;
  insert into public.body_settings (user_id) values (uid) on conflict (user_id) do nothing;
  select * into b from public.body_settings where user_id = uid for update;
  -- keys in the patch replace the stored ones; unknown keys are ignored
  b := jsonb_populate_record(b, p_patch - 'user_id');
  update public.body_settings set
    walk_unit = b.walk_unit, weight_unit = b.weight_unit, height_unit = b.height_unit,
    height_cm = b.height_cm, steps_per_km = b.steps_per_km, calories_on = b.calories_on,
    birth_year = b.birth_year, sex = b.sex, activity = b.activity
  where user_id = uid;
  return public.get_body();
end $$;

-- One weight per day. Saving a day again replaces it.
create function public.save_weight(p_date date, p_kg numeric) returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.profiles where user_id = uid) then raise exception 'Finish sign-up first'; end if;
  if p_date is null or p_date > internal.local_today(uid) or p_date < internal.local_today(uid) - 3660 then
    raise exception 'Pick a day that is not in the future';
  end if;
  if p_kg is null or p_kg < 20 or p_kg > 400 then raise exception 'Check that number'; end if;
  insert into public.body_weights (user_id, local_date, kg) values (uid, p_date, p_kg)
  on conflict (user_id, local_date) do update set kg = excluded.kg;
  return public.get_body();
end $$;

create function public.delete_weight(p_date date) returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  delete from public.body_weights where user_id = uid and local_date = p_date;
  return public.get_body();
end $$;

-- Walking is still stored in km, now to the metre, so that a count typed in
-- steps or miles reads back as typed.
create or replace function public.log_set(p_id uuid, p_exercise text, p_value numeric, p_local_date date)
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

  v := case when ex.id = 'walk' then round(p_value, 3) else round(p_value) end;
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

create or replace function public.update_set(p_id uuid, p_value numeric)
returns jsonb language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); s public.workout_sets; ex public.exercises; v numeric; total numeric;
begin
  select * into s from public.workout_sets where id = p_id and user_id = uid;
  if not found then raise exception 'Set not found'; end if;
  if not internal.day_is_open(uid, s.local_date) then raise exception 'That day is closed'; end if;
  select * into ex from public.exercises
  where id = s.exercise_id and valid_from <= s.local_date order by valid_from desc limit 1;
  v := case when ex.id = 'walk' then round(p_value, 3) else round(p_value) end;
  if v is null or v <= 0 then raise exception 'Enter an amount above zero'; end if;
  select coalesce(sum(value), 0) into total from public.workout_sets
  where user_id = uid and exercise_id = s.exercise_id and local_date = s.local_date and id <> p_id;
  if total + v > ex.max_per_day then raise exception 'That is over the daily limit of % %', ex.max_per_day, ex.unit; end if;
  update public.workout_sets set value = v where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Download my data includes the private body details.
create or replace function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = public, internal as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  return jsonb_build_object(
    'profile', (select to_jsonb(p) - 'user_id' from public.profiles p where user_id = uid),
    'sets', coalesce((select jsonb_agg(jsonb_build_object('date', local_date, 'exercise', exercise_id,
        'set_no', set_no, 'value', value, 'logged_at', logged_at) order by local_date, logged_at)
      from public.workout_sets where user_id = uid), '[]'),
    'days', coalesce((select jsonb_agg(jsonb_build_object('date', local_date, 'status', status,
        'streak_after', streak_after, 'points', points) order by local_date)
      from public.day_results where user_id = uid), '[]'),
    'gems', coalesce((select jsonb_agg(jsonb_build_object('reason', reason, 'change', change,
        'date', covers_date, 'at', created_at) order by id)
      from public.gem_ledger where user_id = uid), '[]'),
    'body', public.get_body());
end $$;

do $$
declare f text;
begin
  foreach f in array array['get_body()', 'save_body(jsonb)', 'save_weight(date, numeric)', 'delete_weight(date)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
