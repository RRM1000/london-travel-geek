-- Bots post straight to /newsletter/subscribe with an address and nothing else, and each one was sent a
-- confirmation email (39 of the first 54 rows, 12 to 22 December 2026). Every form on the site sends its
-- source, and at least one list, so a row with neither is refused and no email goes out. The planner's rows
-- have no lists but do have a source. NOT VALID leaves the old rows alone. Re-runnable.
alter table public.subscribers drop constraint if exists subscribers_from_a_form;
alter table public.subscribers add constraint subscribers_from_a_form
  check (source is not null or cardinality(lists) > 0) not valid;
