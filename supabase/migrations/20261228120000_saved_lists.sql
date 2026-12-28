-- Saved lists (/my-list/): one per email address, opened by a private key and shared by a view key.
-- Only the `saved-list` edge function (service role) reads or writes these: RLS is on with no policies.
-- Kept apart from subscribers, because saving a list is not a newsletter sign-up. Re-runnable.
create table if not exists public.saved_lists (
  id bigint generated always as identity primary key,
  email text not null unique,                     -- lower case; the function sees to it
  key text not null unique default replace(gen_random_uuid()::text, '-', ''),
  view_key text not null unique default replace(gen_random_uuid()::text, '-', ''),
  items jsonb not null default '[]'::jsonb,       -- SavedItem[] (functions/saved-list/merge.ts)
  version int not null default 0,                 -- goes up with each save, so two devices can't overwrite each other
  created_at timestamptz not null default now(),
  used_at timestamptz                             -- null until the link is first opened
);
alter table public.saved_lists enable row level security;

-- What a browser asked to have emailed. It joins the list only when that email's link is opened. One row per
-- email sent, so it is also what the sending limits count.
create table if not exists public.saved_list_batches (
  id bigint generated always as identity primary key,
  list_id bigint not null references public.saved_lists(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  items jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists saved_list_batches_sent on public.saved_list_batches (created_at, list_id);
alter table public.saved_list_batches enable row level security;
