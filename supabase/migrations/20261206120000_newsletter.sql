-- Newsletter and trip planner, phase 1 (see Projects/_briefs/active/LTG-NEWSLETTER-PLAN.md).
-- Our database is the master list; Brevo only sends. Only the `newsletter` edge function
-- (service role) reads or writes these tables: RLS is on with no public policies. Re-runnable.

create table if not exists public.subscribers (
  id bigint generated always as identity primary key,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'unsubscribed')),
  lists text[] not null default '{}',          -- newsletters ticked: countdown, weekend, on-sale, deals, new-guides
  interests text[] not null default '{}',
  source text,                                  -- the page the form was on
  confirm_token text not null default replace(gen_random_uuid()::text, '-', ''),
  unsubscribe_token text not null default replace(gen_random_uuid()::text, '-', ''),
  confirm_sent_at timestamptz,
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  consent_text text,                            -- the wording they agreed to, as shown
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists subscribers_email on public.subscribers (lower(email));
create unique index if not exists subscribers_confirm on public.subscribers (confirm_token);
create unique index if not exists subscribers_unsub on public.subscribers (unsubscribe_token);
alter table public.subscribers enable row level security;

create table if not exists public.trips (
  id bigint generated always as identity primary key,
  public_id text not null default replace(gen_random_uuid()::text, '-', ''),   -- for /my-trip/?id=
  subscriber_id bigint references public.subscribers(id) on delete cascade,
  arrive date,
  depart date,
  days int,
  answers jsonb not null default '{}'::jsonb,   -- interests, budget, children, pace, first visit, staying
  plan jsonb,                                    -- the generated itinerary (phase 3)
  created_at timestamptz not null default now()
);
create unique index if not exists trips_public on public.trips (public_id);
alter table public.trips enable row level security;

create table if not exists public.email_sends (
  id bigint generated always as identity primary key,
  subscriber_id bigint references public.subscribers(id) on delete cascade,
  kind text not null,                            -- confirm, itinerary, countdown-30, weekend ...
  ref text,                                      -- trip public_id or issue date
  provider_id text,                              -- Brevo messageId
  sent_at timestamptz not null default now(),
  unique (subscriber_id, kind, ref)
);
alter table public.email_sends enable row level security;
