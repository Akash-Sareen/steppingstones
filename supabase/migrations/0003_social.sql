-- Friends, invites, the weekly board and nudges.
-- Friends see only: display name, avatar, streak, weekly points and daily totals per exercise.
-- Email, workout times, gem balance and individual sets stay private.

create function internal.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.friendships f
    where f.user_a = least(a, b) and f.user_b = greatest(a, b) and f.status = 'active') $$;

create function internal.invite_hash(p_code text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(upper(regexp_replace(p_code, '\s', '', 'g')), 'UTF8')), 'hex') $$;

-- Invite code: 6 characters, random, valid 7 days, up to 10 people.
create function public.create_invite() returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare
  uid uuid := auth.uid(); alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; code text; i int; b int; tries int := 0;
begin
  if not exists (select 1 from public.profiles where user_id = uid) then raise exception 'Finish sign-up first'; end if;
  if (select count(*) from public.invites where inviter_id = uid and expires_at > internal.clock()) >= 20 then
    raise exception 'You have too many open invites';
  end if;
  loop
    code := '';
    for i in 1..6 loop
      b := get_byte(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 0);
      code := code || substr(alphabet, (b % 31) + 1, 1);
    end loop;
    begin
      insert into public.invites (code_hash, inviter_id, expires_at)
      values (internal.invite_hash(code), uid, internal.clock() + interval '7 days');
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 5 then raise exception 'Try again'; end if;
    end;
  end loop;
  return jsonb_build_object('code', code, 'expires_at', internal.clock() + interval '7 days', 'uses', 10);
end $$;

-- Returns {ok:false,error} for a wrong code instead of raising, so the failed try is recorded.
create function public.redeem_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid(); inv public.invites; fails int; a uuid; b uuid; f public.friendships; v_name text;
begin
  if not exists (select 1 from public.profiles where user_id = uid) then raise exception 'Finish sign-up first'; end if;
  select count(*) into fails from public.invite_attempts
  where user_id = uid and not ok and at > internal.clock() - interval '1 hour';
  if fails >= 5 then
    return jsonb_build_object('ok', false, 'error', 'Too many wrong codes. Try again in an hour.');
  end if;

  select * into inv from public.invites
  where code_hash = internal.invite_hash(p_code) and expires_at > internal.clock() and uses_left > 0
  for update;
  if not found or inv.inviter_id = uid then
    insert into public.invite_attempts (user_id, ok, at) values (uid, false, internal.clock());
    return jsonb_build_object('ok', false, 'error', 'That code is not valid. Check it, or ask for a new one.');
  end if;

  a := least(uid, inv.inviter_id); b := greatest(uid, inv.inviter_id);
  select * into f from public.friendships where user_a = a and user_b = b;
  if found and f.status = 'blocked' then
    insert into public.invite_attempts (user_id, ok, at) values (uid, false, internal.clock());
    return jsonb_build_object('ok', false, 'error', 'That code is not valid. Check it, or ask for a new one.');
  end if;
  if not found then
    insert into public.friendships (user_a, user_b) values (a, b);
    update public.invites set uses_left = uses_left - 1 where id = inv.id;
  end if;
  insert into public.invite_attempts (user_id, ok, at) values (uid, true, internal.clock());
  select display_name into v_name from public.profiles where user_id = inv.inviter_id;
  return jsonb_build_object('ok', true, 'friend', v_name);
end $$;

create function public.remove_friend(p_friend uuid) returns jsonb
language sql security definer set search_path = public, internal as $$
  with d as (delete from public.friendships
    where user_a = least(auth.uid(), p_friend) and user_b = greatest(auth.uid(), p_friend) and status = 'active'
    returning 1)
  select jsonb_build_object('ok', true) $$;

create function public.block_friend(p_friend uuid) returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid();
begin
  if p_friend = uid then raise exception 'You cannot block yourself'; end if;
  insert into public.friendships (user_a, user_b, status, blocked_by)
  values (least(uid, p_friend), greatest(uid, p_friend), 'blocked', uid)
  on conflict (user_a, user_b) do update set status = 'blocked', blocked_by = uid;
  return jsonb_build_object('ok', true);
end $$;

-- Weekly points for a user: each day capped at 100.
create function internal.week_points(p_user uuid, p_ws date) returns numeric
language sql stable security definer set search_path = public, internal as $$
  select coalesce(sum(least(100, p)), 0) from (
    select sum(internal.points_of(s.exercise_id, s.value, s.local_date)) p
    from public.workout_sets s
    where s.user_id = p_user and s.local_date >= p_ws and s.local_date < p_ws + 7
    group by s.local_date) t $$;

-- The board: you and your friends. p_week_start is a Monday; default is the current week.
create function public.friends_overview(p_week_start date default null) returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare
  uid uuid := auth.uid(); ws date; me_today date; r record; v_out jsonb := '[]'; days jsonb; d date; lt date;
  is_me boolean; v_row jsonb; i int; ptsum numeric; act int; pts numeric; totals jsonb; top text; show boolean;
begin
  if not exists (select 1 from public.profiles where user_id = uid) then raise exception 'Finish sign-up first'; end if;
  me_today := internal.local_today(uid);
  ws := coalesce(internal.monday_of(p_week_start), internal.monday_of(me_today));

  for r in
    select p.user_id, p.display_name, p.avatar_url, p.share_totals, p.timezone
    from public.profiles p
    where p.user_id = uid or internal.are_friends(uid, p.user_id)
  loop
    is_me := r.user_id = uid;
    show := is_me or r.share_totals;
    lt := (internal.clock() at time zone r.timezone)::date;
    days := '[]'; ptsum := 0; act := 0;
    for i in 0..6 loop
      d := ws + i;
      continue when d > lt;
      select least(100, coalesce(sum(internal.points_of(s.exercise_id, s.value, s.local_date)), 0)) into pts
      from public.workout_sets s where s.user_id = r.user_id and s.local_date = d;
      select coalesce(jsonb_object_agg(t.exercise_id, t.total), '{}') into totals from (
        select exercise_id, sum(value) total from public.workout_sets
        where user_id = r.user_id and local_date = d group by exercise_id) t;
      top := case when show then internal.day_top(r.user_id, d) else null end;
      if pts > 0 then act := act + 1; end if;
      ptsum := ptsum + pts;
      days := days || jsonb_build_object('date', d, 'points', round(pts, 1), 'top', top,
        'totals', case when show then totals else null end);
    end loop;
    v_row := jsonb_build_object(
      'user_id', r.user_id, 'display_name', r.display_name, 'avatar_url', r.avatar_url, 'me', is_me,
      'streak', internal.streak_now(r.user_id),
      'points', round(ptsum, 1), 'active_days', act, 'days', days,
      'logged_today', exists (select 1 from public.workout_sets where user_id = r.user_id and local_date = lt),
      'nudged_today', exists (select 1 from public.notification_log n
         where n.user_id = r.user_id and n.from_user = uid and n.type = 'nudge' and n.local_date = lt),
      'shares_totals', r.share_totals);
    v_out := v_out || v_row;
  end loop;

  return jsonb_build_object('week_start', ws,
    'final', internal.clock() >= ((ws + 8)::timestamp at time zone 'UTC'),
    'people', (select coalesce(jsonb_agg(x order by (x->>'points')::numeric desc,
                                         (x->>'active_days')::int desc, x->>'display_name'), '[]')
               from jsonb_array_elements(v_out) x));
end $$;

-- A nudge goes to a friend who has not logged today. One per friend per day.
create function public.nudge(p_friend uuid) returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare
  uid uuid := auth.uid(); fr public.profiles; me public.profiles; lt date; tpl record; v_body text; recent int;
begin
  select * into me from public.profiles where user_id = uid;
  if not found then raise exception 'Finish sign-up first'; end if;
  if not internal.are_friends(uid, p_friend) then raise exception 'You can only nudge friends'; end if;
  select * into fr from public.profiles where user_id = p_friend;
  lt := (internal.clock() at time zone fr.timezone)::date;
  if exists (select 1 from public.workout_sets where user_id = p_friend and local_date = lt) then
    return jsonb_build_object('ok', false, 'error', fr.display_name || ' has already logged today.');
  end if;
  select count(*) into recent from public.notification_log
  where from_user = uid and type = 'nudge' and local_date >= lt - 1;
  if recent >= 10 then return jsonb_build_object('ok', false, 'error', 'That is enough nudges for today.'); end if;

  select * into tpl from internal.pick_template(p_friend,
    'nudge', coalesce((select tone from public.notification_prefs where user_id = p_friend), 'friendly'), lt);
  v_body := internal.render(tpl.text, jsonb_build_object('friend', me.display_name));
  begin
    insert into public.notification_log (user_id, from_user, type, template_id, local_date, status, body)
    values (p_friend, uid, 'nudge', tpl.id, lt, 'pending', v_body);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'You already nudged ' || fr.display_name || ' today.');
  end;
  return jsonb_build_object('ok', true);
end $$;

do $$
declare f text;
begin
  foreach f in array array['create_invite()', 'redeem_invite(text)', 'remove_friend(uuid)', 'block_friend(uuid)',
    'friends_overview(date)', 'nudge(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
