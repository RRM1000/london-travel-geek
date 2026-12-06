-- Attractions for the trip planner: one row per thing a visitor plans part of a day around.
-- Loaded from data/attractions/attractions.json by scripts/attractions/load.mjs. Re-runnable.
create table if not exists attractions (
  slug            text primary key,
  name            text not null,
  kind            text not null,
  area            text not null,
  lat             double precision not null,
  lng             double precision not null,
  station         text,
  interests       text[] not null default '{}',
  visit_minutes   int,
  price_band      text,
  adult_price_gbp numeric(7,2),
  price_note      text,
  free            boolean not null default false,
  children        jsonb,
  hours           jsonb,          -- {mon:"10:00-17:00"|"closed"|null, ...} for January 2027
  closed_days     text[] not null default '{}',
  closed_dates    text[] not null default '{}',
  seasonal        text,
  booking         text,           -- none | recommended | required
  timed_entry     boolean,
  indoor          text,           -- yes | no | mixed
  headline        boolean not null default false,
  guide           text,
  operator_url    text,
  source_url      text,
  checked_on      date,
  notes           text,           -- reader-facing only
  updated_at      timestamptz not null default now()
);
create index if not exists attractions_area_idx on attractions (area);
create index if not exists attractions_interests_idx on attractions using gin (interests);
alter table attractions enable row level security;
-- Public read: the planner page and edge function read it; only the service role writes.
drop policy if exists attractions_read on attractions;
create policy attractions_read on attractions for select using (true);
