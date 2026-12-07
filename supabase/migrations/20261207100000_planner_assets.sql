-- Reference lists the trip planner reads that live in the site's source tree (hotels, theatre shows).
-- The edge function can't read src/data and bundling them made it too big to deploy, so
-- scripts/planner/sync-assets.mjs copies them here. Service role only: no public policy.
create table if not exists planner_assets (
  key text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table planner_assets enable row level security;
