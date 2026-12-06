-- Pre-trip countdown emails (phase 5). No new tables: the mailer reads trips, subscribers and email_sends.
-- Two indexes keep the daily 08:00 run cheap. Re-runnable. Not applied: the lead applies it.

-- The countdown picks trips by arrival date.
create index if not exists trips_arrive_idx on public.trips (arrive) where plan is not null and arrive is not null;

-- Every sender counts the last 24 hours of sends against Brevo's 300 a day.
create index if not exists email_sends_sent_at_idx on public.email_sends (sent_at);
