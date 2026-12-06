-- Weekly editions, phase 6 (see Projects/_briefs/active/LTG-EMAILS-BRIEF.md). A draft is built on schedule, the
-- editor gets one preview with an approve link, and only an approved edition is sent. Only the mailer functions
-- (service role) read or write this table: RLS is on with no public policies. Re-runnable.
--
-- approve_token is 64 hex characters (two UUIDs, 244 random bits), because the approve page is public. Approval
-- is a conditional update from 'draft', so a token works once.

create table if not exists public.newsletter_editions (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('weekend', 'on-sale')),
  week_of date not null,                          -- the Friday of the weekend, or the Monday of the on-sale week
  subject text not null,
  intro text not null default '',
  sections jsonb not null default '[]'::jsonb,    -- [{key, title, interests[], items[{title, text, url, when, ticketUrl, ticketLabel}], more}]
  status text not null default 'draft' check (status in ('draft', 'approved', 'sent')),
  approve_token text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  preview_sent_at timestamptz,                    -- when the editor preview went out
  approved_at timestamptz,
  sent_at timestamptz,                            -- when the last recipient was reached
  unique (kind, week_of)
);
create unique index if not exists newsletter_editions_token on public.newsletter_editions (approve_token);
alter table public.newsletter_editions enable row level security;
