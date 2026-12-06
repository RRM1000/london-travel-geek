-- Schedules for the weekly editions (Agent W, phase 6). NOT applied: the lead runs this in the Supabase SQL editor
-- after deploying the mailer function, with the service-role key in place of <SERVICE_ROLE_KEY>.
-- The countdown job is in mailer-jobs.sql.
--
-- pg_cron runs in UTC, London is UTC or UTC+1, so each job is scheduled at both UTC hours and the route's
-- atLondon=<hour> check lets through only the one that is the right London hour. Drafting is also idempotent
-- (a second call for the same week does nothing) and sending is guarded by email_sends, so a double fire is harmless.
--
--   weekend draft   Thursday 07:00 London   emails the preview to EDITOR_EMAIL; nothing goes to readers until approved
--   on-sale draft   Monday 07:00 London     same
--   weekly send     daily 09:00 London      sends approved editions, at most 250 a run; what is left goes next day
--
-- Needs the secret EDITOR_EMAIL on the mailer function (defaults to events@londontravelgeek.co.uk).
-- To remove a job: select cron.unschedule('mailer-weekend-draft');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('mailer-weekend-draft', '0 6,7 * * 4', $$
  select net.http_post(
    url := 'https://edaiinwgjnqdthjanmrd.supabase.co/functions/v1/mailer/weekly-draft?kind=weekend&atLondon=7',
    headers := jsonb_build_object('Authorization', 'Bearer <SERVICE_ROLE_KEY>', 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
$$);

select cron.schedule('mailer-on-sale-draft', '0 6,7 * * 1', $$
  select net.http_post(
    url := 'https://edaiinwgjnqdthjanmrd.supabase.co/functions/v1/mailer/weekly-draft?kind=on-sale&atLondon=7',
    headers := jsonb_build_object('Authorization', 'Bearer <SERVICE_ROLE_KEY>', 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
$$);

select cron.schedule('mailer-weekly-send', '0 8,9 * * *', $$
  select net.http_post(
    url := 'https://edaiinwgjnqdthjanmrd.supabase.co/functions/v1/mailer/weekly-send?atLondon=9',
    headers := jsonb_build_object('Authorization', 'Bearer <SERVICE_ROLE_KEY>', 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
$$);
