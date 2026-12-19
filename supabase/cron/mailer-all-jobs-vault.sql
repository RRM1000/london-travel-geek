-- All mailer schedules (countdown + weekly editions), reading the service-role key from Supabase Vault so no key
-- sits in this file or in cron.job. Needs one Vault secret named 'service_role_key' (Dashboard > Project Settings >
-- Vault, or: select vault.create_secret('<the service_role key>', 'service_role_key');). Until it exists the jobs
-- run but the function answers 401 and nothing is sent. Re-runnable: cron.schedule replaces a job of the same name.
--
-- Times are UTC; each job fires at both possible UTC hours and the function only acts at the right London hour.
--   countdown         daily 08:00 London     pre-trip emails 30, 7 and 1 days out
--   weekend draft     Thursday 07:00 London  preview to EDITOR_EMAIL; nothing reaches readers until approved
--   on-sale draft     Monday 07:00 London    same
--   weekly send       daily 09:00 London     sends approved editions
-- Supersedes mailer-jobs.sql and mailer-weekly-jobs.sql. Remove a job with: select cron.unschedule('<name>');

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.mailer_call(path text, timeout_ms int default 150000) returns bigint
language sql security definer set search_path = public, extensions as $$
  select net.http_post(
    url := 'https://edaiinwgjnqdthjanmrd.supabase.co/functions/v1/mailer/' || path,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key' limit 1), '')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := timeout_ms
  );
$$;
revoke all on function public.mailer_call(text, int) from public, anon, authenticated;

select cron.schedule('mailer-countdown-0700-utc', '0 7 * * *', $$ select public.mailer_call('countdown') $$);
select cron.schedule('mailer-countdown-0800-utc', '0 8 * * *', $$ select public.mailer_call('countdown') $$);
select cron.schedule('mailer-weekend-draft', '0 6,7 * * 4', $$ select public.mailer_call('weekly-draft?kind=weekend&atLondon=7') $$);
select cron.schedule('mailer-on-sale-draft', '0 6,7 * * 1', $$ select public.mailer_call('weekly-draft?kind=on-sale&atLondon=7') $$);
select cron.schedule('mailer-weekly-send', '0 8,9 * * *', $$ select public.mailer_call('weekly-send?atLondon=9') $$);
-- The weekend edition goes out by itself at 09:00 London on its Friday if nobody approved it (Rob, 19 Dec 2026).
select cron.schedule('mailer-weekend-autoapprove', '0 8,9 * * 5', $$ select public.mailer_call('weekly-autoapprove?kind=weekend&atLondon=9') $$);
