-- Rob's own test addresses: never counted in email_stats, and wiped every night so the sign-up and
-- trip-planner forms can be tested again from scratch (the planner allows three plans per address a day).
-- The addresses themselves are never committed: add one in the SQL editor with
--   insert into public.test_addresses (email) values ('someone@example.com') on conflict do nothing;
-- To wipe straight away instead of waiting for the night:  select public.clear_test_subscribers();
-- Deleting a subscriber removes its trips and email_sends too (on delete cascade). Re-runnable.

create table if not exists public.test_addresses (
  email text primary key check (email = lower(email)),
  added_at timestamptz not null default now()
);
alter table public.test_addresses enable row level security;
revoke all on public.test_addresses from anon, authenticated;

create or replace function public.clear_test_subscribers() returns integer
language sql security definer set search_path = public as $$
  with gone as (
    delete from public.subscribers s using public.test_addresses t
     where lower(s.email) = t.email returning s.id
  ) select count(*)::integer from gone
$$;
revoke all on function public.clear_test_subscribers() from public, anon, authenticated;

create or replace view public.email_stats with (security_invoker = true) as
with lists(list, label, sort) as (values
  ('weekend', 'This weekend in London (Thursdays)', 1),
  ('on-sale', 'On sale this week (Mondays)', 2),
  ('deals', 'London deals (monthly)', 3),
  ('new-guides', 'New guides (monthly)', 4),
  ('countdown', 'Trip countdown emails', 5)
),
real_subs as (
  select s.* from public.subscribers s
   where not exists (select 1 from public.test_addresses t where t.email = lower(s.email))
),
real_trips as (
  select tr.* from public.trips tr join real_subs s on s.id = tr.subscriber_id
)
select l.label as what,
       count(s.id) filter (where s.status = 'confirmed') as confirmed,
       count(s.id) filter (where s.status = 'pending') as waiting_to_confirm,
       count(s.id) filter (where s.status = 'unsubscribed') as unsubscribed,
       count(s.id) filter (where s.created_at > now() - interval '7 days') as new_last_7_days,
       l.sort
  from lists l left join real_subs s on l.list = any(s.lists)
 group by l.label, l.sort
union all
select 'Trip plans requested', count(*), null, null, count(*) filter (where t.created_at > now() - interval '7 days'), 6
  from real_trips t
union all
select 'Different people who asked for a plan', count(distinct t.subscriber_id), null, null,
       count(distinct t.subscriber_id) filter (where t.created_at > now() - interval '7 days'), 7
  from real_trips t
order by sort;

revoke all on public.email_stats from anon, authenticated;

-- 03:30 UTC every night, outside every mailer run.
select cron.unschedule('clear-test-subscribers') where exists (select 1 from cron.job where jobname = 'clear-test-subscribers');
select cron.schedule('clear-test-subscribers', '30 3 * * *', $$ select public.clear_test_subscribers() $$);
