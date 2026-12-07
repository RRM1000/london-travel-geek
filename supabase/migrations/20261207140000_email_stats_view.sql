-- One view Rob can open in the Supabase Table Editor to see sign-ups: a row per email list (confirmed, waiting to
-- confirm, unsubscribed, new this week), plus trip-planner requests. No emails or personal data in it.
-- security_invoker so it never exposes more than the caller can already read; the anon and logged-in API roles
-- get nothing. Re-runnable.
create or replace view public.email_stats with (security_invoker = true) as
with lists(list, label, sort) as (values
  ('weekend', 'This weekend in London (Thursdays)', 1),
  ('on-sale', 'On sale this week (Mondays)', 2),
  ('deals', 'London deals (monthly)', 3),
  ('new-guides', 'New guides (monthly)', 4),
  ('countdown', 'Trip countdown emails', 5)
)
select l.label as what,
       count(*) filter (where s.status = 'confirmed') as confirmed,
       count(*) filter (where s.status = 'pending') as waiting_to_confirm,
       count(*) filter (where s.status = 'unsubscribed') as unsubscribed,
       count(*) filter (where s.created_at > now() - interval '7 days') as new_last_7_days,
       l.sort
  from lists l left join public.subscribers s on l.list = any(s.lists)
 group by l.label, l.sort
union all
select 'Trip plans requested', count(*), null, null, count(*) filter (where t.created_at > now() - interval '7 days'), 6
  from public.trips t
union all
select 'Different people who asked for a plan', count(distinct t.subscriber_id), null, null,
       count(distinct t.subscriber_id) filter (where t.created_at > now() - interval '7 days'), 7
  from public.trips t
order by sort;

revoke all on public.email_stats from anon, authenticated;
