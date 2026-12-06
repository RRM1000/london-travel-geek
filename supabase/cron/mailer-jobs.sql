-- pg_cron jobs for the mailer edge function: the pre-trip countdown (phase 5). NOT applied: the lead runs this after
-- deploying the `mailer` function (verify_jwt = true) and applying supabase/migrations/20261206180000_mailer_countdown.sql.
-- The weekly emails' jobs are in supabase/cron/mailer-weekly-jobs.sql (Agent W).
--
-- Before running, replace:
--   <PROJECT_REF>        the London Travel Geek Supabase project ref (the xxxx in https://xxxx.supabase.co)
--   <SERVICE_ROLE_KEY>   the service-role JWT. The function refuses any other bearer token, the anon key included.
-- Needs the pg_cron and pg_net extensions (Dashboard > Database > Extensions).
--
-- pg_cron runs in UTC and London is UTC or UTC+1, so the job is scheduled at 07:00 and 08:00 UTC. The function only
-- sends when it is 08:00 in London and answers {"skipped": "not 08:00 in London"} on the other run. Both runs are
-- harmless: nothing is ever sent twice (email_sends is unique on subscriber, kind and trip).
--
-- A run sends at most 250 emails. Anything left goes out on the next daily run.

select cron.schedule(
  'mailer-countdown-0700-utc',
  '0 7 * * *',
  $$ select net.http_post(
       url := 'https://<PROJECT_REF>.supabase.co/functions/v1/mailer/countdown',
       headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer <SERVICE_ROLE_KEY>'),
       body := '{}'::jsonb,
       timeout_milliseconds := 150000
     ) $$
);

select cron.schedule(
  'mailer-countdown-0800-utc',
  '0 8 * * *',
  $$ select net.http_post(
       url := 'https://<PROJECT_REF>.supabase.co/functions/v1/mailer/countdown',
       headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer <SERVICE_ROLE_KEY>'),
       body := '{}'::jsonb,
       timeout_milliseconds := 150000
     ) $$
);

-- To check without sending (builds and counts, logs nothing), call once by hand with dry=1 and a date:
--   select net.http_post(
--     url := 'https://<PROJECT_REF>.supabase.co/functions/v1/mailer/countdown?dry=1&date=2027-01-05',
--     headers := jsonb_build_object('Authorization', 'Bearer <SERVICE_ROLE_KEY>'), body := '{}'::jsonb);
--   select * from net._http_response order by id desc limit 1;

-- To remove the jobs:
--   select cron.unschedule('mailer-countdown-0700-utc');
--   select cron.unschedule('mailer-countdown-0800-utc');
