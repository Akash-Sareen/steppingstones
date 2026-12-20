-- Download my data (A5) and delete my account (A6).

create function public.export_my_data() returns jsonb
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
      from public.gem_ledger where user_id = uid), '[]'));
end $$;

-- Removes every personal row, push subscription and friendship in one step.
-- Everything references profiles or auth.users with ON DELETE CASCADE.
create function public.delete_my_account() returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  delete from public.profiles where user_id = uid;
  delete from auth.users where id = uid;
  return jsonb_build_object('ok', true);
end $$;

do $$
declare f text;
begin
  foreach f in array array['export_my_data()', 'delete_my_account()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
