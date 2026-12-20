-- Run this ONCE in the Supabase SQL editor, after the migrations and after you deploy send-push.
-- It is not a migration because it holds your project address and secret.
-- Replace the two placeholders below before you run it.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Keep the project address and cron secret in Vault, not in the job text.
select vault.create_secret('https://YOUR-PROJECT-REF.supabase.co', 'project_url');
select vault.create_secret('PASTE-THE-SAME-CRON_SECRET-YOU-SET-ON-THE-FUNCTION', 'cron_secret');

-- Every 5 minutes: ask the push function what is due.
select cron.schedule('push-every-5-min', '*/5 * * * *', $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 20000);
$$);

-- Every 15 minutes: settle days whose noon cut-off has passed, and hand out Monday gems.
select cron.schedule('settle-days', '*/15 * * * *', $$ select internal.settle_all(); $$);
select cron.schedule('weekly-gems', '*/15 * * * *', $$ select internal.grant_weekly_gems(); $$);

-- To check they are running:  select * from cron.job_run_details order by start_time desc limit 10;
