-- A tiny public function for the daily keep-alive job, so a free project is not paused for inactivity.
create function public.keepalive() returns timestamptz
language sql stable security definer set search_path = public as $$
  select internal.clock() $$;
revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;
