-- Reminders. A cron job calls the send-push edge function every 5 minutes. The function asks
-- plan_notifications() what is due. Planning claims each message in notification_log first, so a
-- message is never sent twice. Messages come from a stored list, so there is no AI cost.

create function internal.ordinal(n int) returns text
language sql immutable as $$
  select n || case when n % 100 between 11 and 13 then 'th'
                   when n % 10 = 1 then 'st' when n % 10 = 2 then 'nd' when n % 10 = 3 then 'rd' else 'th' end $$;

create function internal.render(p_text text, p_vars jsonb) returns text
language plpgsql immutable as $$
declare k text; t text := p_text;
begin
  for k in select jsonb_object_keys(p_vars) loop
    t := replace(t, '{' || k || '}', p_vars ->> k);
  end loop;
  return t;
end $$;

-- A message does not repeat for the same user within 14 days.
create function internal.pick_template(p_user uuid, p_type text, p_tone text, p_date date)
returns table (id int, text text)
language sql stable security definer set search_path = public as $$
  select t.id, t.text from public.message_templates t
  where t.type = p_type and t.tone = p_tone
  order by exists (select 1 from public.notification_log n
                   where n.user_id = p_user and n.template_id = t.id and n.local_date > p_date - 14),
           (select max(n.local_date) from public.notification_log n
            where n.user_id = p_user and n.template_id = t.id) nulls first,
           random()
  limit 1 $$;

-- One jsonb row per device that should receive the message.
create function internal.emit(p_log_id bigint, p_user uuid, p_body text, p_url text default '/?log=1')
returns setof jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object('log_id', p_log_id, 'user_id', p_user, 'sub_id', s.id, 'endpoint', s.endpoint,
         'p256dh', s.p256dh, 'auth', s.auth, 'title', 'SteppingStones', 'body', p_body, 'url', p_url)
  from public.push_subscriptions s where s.user_id = p_user $$;

create function public.plan_notifications() returns setof jsonb
language plpgsql security definer set search_path = public, internal as $$
declare
  u record; nz record; gm record;
  now_ts timestamptz := internal.clock();
  lts timestamp; ld date; secs int; wd int; wsecs int; quiet boolean; sent_n int;
  v_logged boolean; v_paused boolean; v_streak int; v_gems int;
  tpl record; wtpl record; v_body text; v_wbody text; log_id bigint; vars jsonb; kind text;
  v_rank int; top_pts numeric; my_pts numeric; prev_ws date; fr_count int;
begin
  -- nudges that waited for a quiet day to pass are dropped
  update public.notification_log set status = 'failed'
  where type = 'nudge' and status = 'pending' and local_date < ((now_ts at time zone 'UTC')::date - 2);

  for u in
    select p.user_id, p.timezone, p.display_name, np.tone, np.quiet_start, np.quiet_end, np.types_on
    from public.profiles p join public.notification_prefs np on np.user_id = p.user_id
    where exists (select 1 from public.push_subscriptions s where s.user_id = p.user_id)
  loop
    lts := now_ts at time zone u.timezone;
    ld := lts::date;
    secs := extract(epoch from lts::time)::int;
    wd := extract(isodow from lts)::int;
    quiet := case when u.quiet_start <= u.quiet_end
                  then lts::time >= u.quiet_start and lts::time < u.quiet_end
                  else lts::time >= u.quiet_start or lts::time < u.quiet_end end;
    -- at most 3 messages a day, nudges included
    select count(*) into sent_n from public.notification_log
    where user_id = u.user_id and local_date = ld and status = 'sent';

    v_logged := exists (select 1 from public.workout_sets where user_id = u.user_id and local_date = ld);
    v_paused := exists (select 1 from public.planned_pauses where user_id = u.user_id and local_date = ld);
    v_streak := internal.streak_now(u.user_id);
    v_gems := internal.gem_balance(u.user_id);
    vars := jsonb_build_object('name', u.display_name, 'streak', v_streak, 'gems', v_gems);

    -- 1. friend nudges (not in quiet hours)
    if 'nudge' = any (u.types_on) and not quiet then
      for nz in select id, body from public.notification_log
                where user_id = u.user_id and type = 'nudge' and status = 'pending' order by id
      loop
        exit when sent_n >= 3;
        update public.notification_log set status = 'sent', sent_at = now_ts where id = nz.id;
        return query select * from internal.emit(nz.id, u.user_id, nz.body);
        sent_n := sent_n + 1;
      end loop;
    end if;

    -- 2. a gem was spent on a missed day (not in quiet hours, not before 08:00)
    if 'gem' = any (u.types_on) and not quiet and secs >= 8 * 3600 then
      for gm in select covers_date from public.gem_ledger
                where user_id = u.user_id and reason = 'auto' and covers_date >= ld - 2
                  and not exists (select 1 from public.notification_log n
                                  where n.user_id = u.user_id and n.type = 'gem' and n.local_date = gem_ledger.covers_date)
      loop
        exit when sent_n >= 3;
        select * into tpl from internal.pick_template(u.user_id, 'gem', u.tone, ld);
        continue when tpl.id is null;
        v_body := internal.render(tpl.text, vars);
        insert into public.notification_log (user_id, type, template_id, local_date, status, body, sent_at)
        values (u.user_id, 'gem', tpl.id, gm.covers_date, 'sent', v_body, now_ts)
        on conflict do nothing returning id into log_id;
        continue when log_id is null;
        return query select * from internal.emit(log_id, u.user_id, v_body);
        sent_n := sent_n + 1;
      end loop;
    end if;

    -- 3. the workout-time message. A workout planned inside quiet hours still gets its reminder.
    wsecs := coalesce((select extract(epoch from workout_time)::int from public.schedules
                       where user_id = u.user_id and weekday = wd), 18 * 3600);
    if 'workout' = any (u.types_on) and sent_n < 3 and secs >= wsecs and secs < wsecs + 5400 then
      kind := case when v_paused then 'rest' when v_logged then 'done' else 'workout' end;
      select * into tpl from internal.pick_template(u.user_id, kind, u.tone, ld);
      if tpl.id is not null then
        v_body := internal.render(tpl.text, vars);
        -- Monday: join last week's result to the message
        if wd = 1 and 'weekly' = any (u.types_on) then
          prev_ws := internal.monday_of(ld) - 7;
          select count(*) into fr_count from public.friendships f
          where f.status = 'active' and (f.user_a = u.user_id or f.user_b = u.user_id);
          if fr_count > 0 then
            my_pts := internal.week_points(u.user_id, prev_ws);
            select coalesce(max(internal.week_points(p.user_id, prev_ws)), 0) into top_pts
            from public.profiles p where internal.are_friends(u.user_id, p.user_id);
            select 1 + count(*) into v_rank from public.profiles p
            where internal.are_friends(u.user_id, p.user_id) and internal.week_points(p.user_id, prev_ws) > my_pts;
            select * into wtpl from internal.pick_template(u.user_id,
              case when v_rank = 1 then 'weekly_top' else 'weekly' end, u.tone, ld);
            if wtpl.id is not null then
              v_wbody := internal.render(wtpl.text, jsonb_build_object('rank', internal.ordinal(v_rank),
                'gap', round(greatest(top_pts - my_pts, 0))::int));
              v_body := v_body || ' ' || v_wbody;
            end if;
          end if;
        end if;
        insert into public.notification_log (user_id, type, template_id, local_date, status, body, sent_at)
        values (u.user_id, 'workout', tpl.id, ld, 'sent', v_body, now_ts)
        on conflict do nothing returning id into log_id;
        if log_id is not null then
          return query select * from internal.emit(log_id, u.user_id, v_body);
          sent_n := sent_n + 1;
        end if;
      end if;
      log_id := null;
    end if;

    -- 4. evening warning, only if nothing is logged and the streak is at risk
    if 'risk' = any (u.types_on) and sent_n < 3 and not quiet and secs >= 20.5 * 3600 and secs < 22.5 * 3600
       and not v_logged and not v_paused and v_streak > 0 then
      select * into tpl from internal.pick_template(u.user_id, 'risk', u.tone, ld);
      if tpl.id is not null then
        v_body := internal.render(tpl.text, vars);
        insert into public.notification_log (user_id, type, template_id, local_date, status, body, sent_at)
        values (u.user_id, 'risk', tpl.id, ld, 'sent', v_body, now_ts)
        on conflict do nothing returning id into log_id;
        if log_id is not null then
          return query select * from internal.emit(log_id, u.user_id, v_body);
          sent_n := sent_n + 1;
        end if;
        log_id := null;
      end if;
    end if;
  end loop;
end $$;

-- The edge function reports back, and removes devices the push service says are gone.
create function public.mark_notification(p_log_id bigint, p_ok boolean, p_sub_id uuid default null, p_gone boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_ok then
    if p_sub_id is not null then update public.push_subscriptions set last_ok_at = internal.clock() where id = p_sub_id; end if;
  else
    if p_gone and p_sub_id is not null then delete from public.push_subscriptions where id = p_sub_id; end if;
    if not exists (select 1 from public.push_subscriptions s
                   join public.notification_log n on n.user_id = s.user_id where n.id = p_log_id) then
      update public.notification_log set status = 'failed' where id = p_log_id;
    end if;
  end if;
end $$;

revoke all on function public.plan_notifications() from public, anon, authenticated;
revoke all on function public.mark_notification(bigint, boolean, uuid, boolean) from public, anon, authenticated;
grant execute on function public.plan_notifications() to service_role;
grant execute on function public.mark_notification(bigint, boolean, uuid, boolean) to service_role;
