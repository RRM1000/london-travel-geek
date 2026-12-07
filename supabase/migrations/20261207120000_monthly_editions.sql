-- The monthly editions: London deals (drafted on the 1st) and New guides (drafted on the 2nd), reviewed and sent
-- exactly like the weekly ones. Articles gain their description for the New guides email. Re-runnable.
alter table public.newsletter_editions drop constraint if exists newsletter_editions_kind_check;
alter table public.newsletter_editions add constraint newsletter_editions_kind_check
  check (kind in ('weekend', 'on-sale', 'deals', 'new-guides'));

alter table public.articles add column if not exists description text;

select cron.schedule('mailer-deals-draft', '0 6,7 1 * *', $$ select public.mailer_call('weekly-draft?kind=deals&atLondon=7') $$);
select cron.schedule('mailer-new-guides-draft', '0 6,7 2 * *', $$ select public.mailer_call('weekly-draft?kind=new-guides&atLondon=7') $$);
